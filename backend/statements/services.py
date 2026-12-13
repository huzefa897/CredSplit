"""Statement services: a PDF in, a verified statement out, and every change after that.

Two layers. The first (`parse_pdf`, `extract_and_reconcile`) is what commands call: no database.
The second is the product flow: each function is one transaction, scoped through
`groups_for_user` (another person's statement is a 404), and nothing here puts statement text in
an error or a log (docs/statements.md, "Rules").

A statement is verified only when every one of the five checks passes. After every correction the
stored rows are rebuilt into a `Statement` and checked again against the PDF's own stored text, so
an edit that disagrees with the PDF keeps failing. There is no override.
"""

from __future__ import annotations

import dataclasses
from datetime import date
from pathlib import Path

from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.files.base import ContentFile
from django.db import IntegrityError, transaction
from django.db.models import F
from django.utils import timezone
from rest_framework.exceptions import NotFound, ValidationError

from groups import services as group_services
from groups.models import ExpenseGroup, Member
from groups.queries import groups_for_user

from .errors import StatementError, conflict, refused
from .extraction import PARSER_VERSION
from .extraction.extract import read_pdf
from .extraction.issuers import get_issuer, identify_issuer
from .extraction.model import Kind, SkippedLine, Transaction, UnmatchedLine
from .extraction.model import Statement as ParsedStatement
from .extraction.reconcile import (
    ReconciliationReport,
    StatementHeader,
    align_to_text_lines,
    reconcile,
    statement_from_rows,
)
from .limits import MAX_DESCRIPTION_LENGTH, MAX_UPLOAD_BYTES
from .models import Correction, Statement, StatementParticipant, StatementRow, UploadAttempt
from .pdfinfo import check_pdf, fingerprint, read_content

# --- the extraction core (no database) -------------------------------------------------------


def parse_pdf(path: Path, engine: str = "pdfplumber", issuer: str = "ANZ") -> ParsedStatement:
    """Parse one statement PDF. Raises NoTextLayerError when a page has content but no text."""
    return get_issuer(issuer).parse(read_pdf(path, engine, text=False).words)


def extract_and_reconcile(
    path: Path, engine: str = "pdfplumber", issuer: str = "ANZ"
) -> tuple[ParsedStatement, ReconciliationReport]:
    """Parse and reconcile. The checks read the PDF's plain text, independent of the parser."""
    content = read_pdf(path, engine)  # one open: text-layer check, words and plain text
    statement = get_issuer(issuer).parse(content.words)
    return statement, reconcile(statement, content.text_lines)


# --- helpers ---------------------------------------------------------------------------------

EDITABLE_FIELDS = ("date", "description", "amount_cents", "balance_cents", "kind")


def _lock_statement(
    statement, actor, version: int | None = None, *, allow_archived: bool = False
) -> Statement:
    """Row-lock the statement (only if `actor` may see it) and re-read it. A stale `version`
    means someone else changed it since this person loaded it. An archived group is read-only,
    so nothing may change its statements (only discarding, to clean up, passes `allow_archived`)."""
    try:
        locked = (
            Statement.objects.select_for_update(of=("self",))
            .select_related("group")
            .get(pk=statement.pk, group__in=groups_for_user(actor))
        )
    except Statement.DoesNotExist:
        raise NotFound() from None
    if locked.group.is_archived and not allow_archived:
        raise conflict("group_archived", "This group is archived. Restore it to change it.")
    if version is not None and version != locked.version:
        raise conflict(
            "stale", "This statement changed somewhere else. Reload it to see the latest."
        )
    return locked


def _require_in_review(statement: Statement) -> None:
    if statement.status == Statement.Status.IN_REVIEW:
        return
    if statement.status == Statement.Status.FINALISED:
        raise conflict("statement_finalised", "This statement is finalised and can't change.")
    raise conflict("statement_locked", "This statement is verified, so its rows can't change.")


def _to_transaction(row: StatementRow) -> Transaction:
    return Transaction(
        date=row.date,
        description_raw=row.description,
        amount_cents=row.amount_cents,
        kind=Kind(row.kind),
        page=row.page,
        line_index=row.line_index,
        source_text=row.source_text,
        balance_cents=row.balance_cents,
        transaction_date=row.transaction_date,
        card_last4=row.card_last4 or None,
        kind_needs_review=row.kind_needs_review,
    )


def _header(statement: Statement) -> StatementHeader:
    return StatementHeader(
        issuer=statement.issuer,
        account_last4=statement.account_last4 or None,
        period_start=statement.period_start,
        period_end=statement.period_end,
        opening_balance_cents=statement.opening_balance_cents,
        closing_balance_cents=statement.closing_balance_cents,
        declared_totals=dict(statement.declared_totals),
        skipped=tuple(SkippedLine(**s) for s in statement.skipped_lines),
    )


def _report(statement: Statement, rows: list[StatementRow]) -> ReconciliationReport:
    """The five checks over the stored rows, against the PDF's own stored text."""
    rebuilt = statement_from_rows(_header(statement), [_to_transaction(r) for r in rows])
    return reconcile(rebuilt, statement.text_lines)


def _checks_json(report: ReconciliationReport, rows: list[StatementRow]) -> dict:
    """The report as stored, with each check's row indices also given as row ids."""
    data = report.as_dict()
    for check in data["checks"]:
        check["row_ids"] = [rows[i].pk for i in check["rows"] if i < len(rows)]
    return data


def _recheck(statement: Statement, *, bump: bool = True) -> Statement:
    """Run all five checks on the stored rows and set the status. Verified needs every check to
    pass and no kind left to confirm; nothing else verifies a statement."""
    rows = list(statement.rows.all())
    report = _report(statement, rows)
    statement.checks = _checks_json(report, rows)
    if report.passed and not any(r.kind_needs_review for r in rows):
        statement.status = Statement.Status.VERIFIED
        statement.verified_at = timezone.now()
        _adopt_account(statement)
    if bump:
        statement.version += 1
    statement.corrections_count = statement.corrections.exclude(
        action=Correction.Action.KIND
    ).count()
    statement.save()
    return statement


def _adopt_account(statement: Statement) -> None:
    """A verified statement sets the group's account and introduces its cards (S2, K2); the
    rules are the groups app's."""
    group_services.record_verified_statement(
        statement.group,
        statement.owner,
        account_last4=statement.account_last4,
        card_last4s=set(statement.rows.values_list("card_last4", flat=True)),
    )


def _checks_summary(checks: dict) -> dict:
    return {c["name"]: c["passed"] for c in checks.get("checks", [])}


def _date_json(value: date | None) -> str | None:
    return value.isoformat() if value else None


def _row_json(row: StatementRow) -> dict:
    return {
        "date": _date_json(row.date),
        "description": row.description,
        "amount_cents": row.amount_cents,
        "balance_cents": row.balance_cents,
        "kind": row.kind,
    }


def _log_attempt(group, actor, **fields) -> UploadAttempt:
    return UploadAttempt.objects.create(group=group, actor=actor, **fields)


def _is_int(value) -> bool:
    return type(value) is int


# --- upload ----------------------------------------------------------------------------------


@dataclasses.dataclass(frozen=True)
class Extraction:
    """What reading a PDF produced, before anything is stored."""

    statement: ParsedStatement
    text_lines: list[list[str]]


def read_statement(data: bytes) -> Extraction:
    """Look inside the PDF, identify its bank and parse it. Raises a coded StatementError."""
    check_pdf(data)
    content = read_content(data)
    issuer = identify_issuer(content.text_lines)
    if issuer is None:
        raise refused("unsupported_format", "This bank's statements aren't supported yet.")
    try:
        parsed = issuer.parse(content.words)
    except ValueError:  # the layout isn't the one this parser knows; never show its message
        raise refused(
            "unsupported_format", "This bank's statements aren't supported yet."
        ) from None
    return Extraction(align_to_text_lines(parsed, content.text_lines), content.text_lines)


def ingest(
    group: ExpenseGroup,
    upload,
    actor,
    *,
    replace: Statement | None = None,
    confirm_account: bool = False,
) -> Statement:
    """Read an uploaded PDF into a statement in `group`. It is verified, or in review. Raises a
    StatementError (400 for a file that can't be used, 409 for a state that says no) and logs the
    attempt either way; a refused file is not kept (U4)."""
    data = upload.read(MAX_UPLOAD_BYTES + 1)
    name = (getattr(upload, "name", "") or "")[:255]
    digest = fingerprint(data)
    try:
        with transaction.atomic():
            return _ingest(group, data, name, digest, actor, replace, confirm_account)
    except StatementError as exc:
        if exc.status_code in (400, 409):
            with transaction.atomic():
                _log_attempt(
                    group,
                    actor,
                    file_name=name,
                    size=len(data),
                    fingerprint=digest,
                    result=UploadAttempt.Result.REFUSED,
                    reason_code=exc.code,
                )
        raise


def _ingest(group, data, name, digest, actor, replace, confirm_account) -> Statement:
    try:
        group = ExpenseGroup.objects.select_for_update().get(pk=group.pk, owner=actor)
    except ExpenseGroup.DoesNotExist:
        raise NotFound() from None
    if group.is_archived:
        raise conflict("group_archived", "This group is archived. Restore it to upload.")
    extraction = read_statement(data)
    return create_from_extraction(
        group, actor, extraction, data, name, digest, replace, confirm_account
    )


def create_from_extraction(
    group: ExpenseGroup,
    actor,
    extraction: Extraction,
    data: bytes,
    file_name: str,
    digest: str,
    replace: Statement | None = None,
    confirm_account: bool = False,
) -> Statement:
    """Check duplicates, then store a parsed statement, its rows and the PDF. Split from `ingest`
    so tests can store a deliberately damaged statement and correct it. Call inside a
    transaction, with the group locked."""
    parsed = extraction.statement
    if existing := Statement.objects.filter(owner=actor, fingerprint=digest).first():
        raise conflict(
            "duplicate_file",
            "This exact file has already been uploaded.",
            statementId=str(existing.pk),
        )
    same_period = (
        Statement.objects.filter(
            group=group,
            account_last4=parsed.card_last4 or "",
            period_start=parsed.period_start,
            period_end=parsed.period_end,
        ).first()
        if parsed.card_last4
        else None
    )
    replaced_name = ""
    if same_period is not None:
        finalised = same_period.status == Statement.Status.FINALISED
        if replace is None or replace.pk != same_period.pk or finalised:
            raise conflict(
                "same_period",
                "There is already a statement for this account and period.",
                statementId=str(same_period.pk),
                canReplace=not finalised,
            )
        replaced_name = _discard(same_period, actor, UploadAttempt.Result.REPLACED)
    elif replace is not None:
        raise conflict("same_period", "That statement isn't for the same account and period.")

    current = group.account_last4
    if current and parsed.card_last4 and parsed.card_last4 != current and not confirm_account:
        raise conflict(
            "account_changed",
            f"This group uses account ••{current}. Use ••{parsed.card_last4} from now on?",
            current=current,
            new=parsed.card_last4,
        )

    rows = list(parsed.transactions)
    statement = Statement(
        group=group,
        owner=actor,
        created_by=actor,
        issuer=parsed.issuer,
        account_last4=parsed.card_last4 or "",
        period_start=parsed.period_start,
        period_end=parsed.period_end,
        opening_balance_cents=parsed.opening_balance_cents,
        closing_balance_cents=parsed.closing_balance_cents,
        declared_totals=dict(parsed.declared_totals),
        skipped_lines=[dataclasses.asdict(s) for s in StatementHeader.of(parsed).skipped],
        fingerprint=digest,
        text_lines=extraction.text_lines,
        parser_version=PARSER_VERSION,
    )
    statement.pdf.save("statement.pdf", ContentFile(data), save=False)
    try:
        statement.save()
        StatementRow.objects.bulk_create(
            StatementRow(
                statement=statement,
                position=i,
                date=t.date,
                transaction_date=t.transaction_date,
                description=t.description_raw,
                amount_cents=t.amount_cents,
                balance_cents=t.balance_cents,
                kind=t.kind.value,
                kind_needs_review=t.kind_needs_review,
                card_last4=t.card_last4 or "",
                page=t.page,
                line_index=t.line_index,
                source_text=t.source_text,
            )
            for i, t in enumerate(rows)
        )
        _recheck(statement, bump=False)
        _log_attempt(
            group,
            actor,
            file_name=file_name or replaced_name,
            size=len(data),
            fingerprint=digest,
            result=(
                UploadAttempt.Result.VERIFIED
                if statement.status == Statement.Status.VERIFIED
                else UploadAttempt.Result.IN_REVIEW
            ),
            checks_summary=_checks_summary(statement.checks),
            statement=statement,
        )
    except BaseException:
        statement.pdf.storage.delete(statement.pdf.name)  # nothing half-stored
        raise
    return statement


# --- corrections -----------------------------------------------------------------------------


def _record(statement, actor, action, *, row=None, field="", before=None, after=None):
    Correction.objects.create(
        statement=statement,
        row=row,
        action=action,
        field=field,
        before=before,
        after=after,
        actor=actor,
    )


def _row(statement: Statement, row_id) -> StatementRow:
    try:
        return statement.rows.get(pk=row_id)
    except (StatementRow.DoesNotExist, ValueError, DjangoValidationError):
        raise NotFound() from None


def _clean_changes(changes: dict) -> dict:
    unknown = set(changes) - set(EDITABLE_FIELDS)
    if unknown:
        raise ValidationError({name: ["This field can't be edited."] for name in sorted(unknown)})
    clean = {}
    for key, value in changes.items():
        if key == "date":
            ok = isinstance(value, date)
        elif key == "description":
            value = " ".join(str(value or "").split())
            ok = bool(value) and len(value) <= MAX_DESCRIPTION_LENGTH
        elif key == "amount_cents":
            ok = _is_int(value) and value != 0
        elif key == "balance_cents":
            ok = value is None or _is_int(value)
        else:
            ok = value in {k.value for k in Kind}
        if not ok:
            raise ValidationError({key: ["This value isn't valid."]})
        clean[key] = value
    return clean


def edit_row(statement, row_id, actor, version: int, **changes) -> Statement:
    """Change a row's date, description, amount, balance or kind. Each changed field is one
    correction with its value before and after."""
    changes = _clean_changes(changes)
    with transaction.atomic():
        statement = _lock_statement(statement, actor, version)
        _require_in_review(statement)
        row = _row(statement, row_id)
        changed = False
        for key, value in changes.items():
            before = getattr(row, key)
            if before == value:
                continue
            _record(
                statement,
                actor,
                Correction.Action.EDIT,
                row=row,
                field=key,
                before=_date_json(before) if key == "date" else before,
                after=_date_json(value) if key == "date" else value,
            )
            setattr(row, key, value)
            if key == "kind":
                row.kind_needs_review = False  # choosing a kind is confirming it
            changed = True
        if not changed:
            return statement
        row.save()
        return _recheck(statement)


def remove_row(statement, row_id, actor, version: int) -> Statement:
    """Remove a row the parser invented. The PDF line it came from, if there is one, is then an
    unmatched line again, so removing a real row can't make a statement pass."""
    with transaction.atomic():
        statement = _lock_statement(statement, actor, version)
        _require_in_review(statement)
        row = _row(statement, row_id)
        _record(
            statement, actor, Correction.Action.REMOVE, row=row, before=_row_json(row), after=None
        )
        row.delete()
        _renumber(statement)
        return _recheck(statement)


def _renumber(statement: Statement) -> None:
    rows = list(statement.rows.all())
    for i, row in enumerate(rows):
        row.position = i
    StatementRow.objects.bulk_update(rows, ["position"])


def unmatched_lines(statement: Statement) -> list[UnmatchedLine]:
    """The PDF lines that look like rows and that no stored row accounts for."""
    report = _report(statement, list(statement.rows.all()))
    return next(c for c in report.checks if c.name == "coverage").unmatched_lines


def add_row(
    statement,
    actor,
    version: int,
    *,
    page: int,
    line_index: int,
    kind_value: str,
    row_date: date,
    description: str,
    amount_cents: int,
    balance_cents: int | None,
    transaction_date: date | None = None,
    card_last4: str | None = None,
) -> Statement:
    """Add a row the parser missed, from one of the PDF's unmatched lines. The row keeps that
    line's text, so it can't be invented: the checks compare it with that text."""
    values = _clean_changes(
        {
            "date": row_date,
            "description": description,
            "amount_cents": amount_cents,
            "balance_cents": balance_cents,
            "kind": kind_value,
        }
    )
    with transaction.atomic():
        statement = _lock_statement(statement, actor, version)
        _require_in_review(statement)
        line = next(
            (u for u in unmatched_lines(statement) if (u.page, u.line_index) == (page, line_index)),
            None,
        )
        if line is None:
            raise ValidationError({"lineIndex": ["This isn't one of the unmatched PDF lines."]})
        rank = sum(1 for r in statement.rows.all() if (r.page, r.line_index) < (page, line_index))
        statement.rows.filter(position__gte=rank).update(position=F("position") + 1)
        row = StatementRow.objects.create(
            statement=statement,
            position=rank,
            date=values["date"],
            transaction_date=transaction_date,
            description=values["description"],
            amount_cents=values["amount_cents"],
            balance_cents=values["balance_cents"],
            kind=values["kind"],
            card_last4=card_last4 or "",
            page=page,
            line_index=line_index,
            source_text=line.text,
            origin=StatementRow.Origin.ADDED,
        )
        _record(statement, actor, Correction.Action.ADD, row=row, after=_row_json(row))
        return _recheck(statement)


def set_declared_total(statement, actor, version: int, *, name: str, cents: int) -> Statement:
    """Type in a total the parser couldn't read (C5). Only a missing total can be typed; it is
    still checked against the rows."""
    if not _is_int(cents) or cents < 0:
        raise ValidationError({"declaredTotals": ["This value isn't valid."]})
    with transaction.atomic():
        statement = _lock_statement(statement, actor, version)
        _require_in_review(statement)
        required = get_issuer(statement.issuer).required_totals
        if name not in required:
            raise ValidationError({"declaredTotals": [f"Unknown total: {name}."]})
        if name in statement.declared_totals:
            raise conflict(
                "total_already_read", "This total was read from the PDF, so it can't be typed."
            )
        _record(statement, actor, Correction.Action.TOTAL, field=name, before=None, after=cents)
        statement.declared_totals = {**statement.declared_totals, name: cents}
        return _recheck(statement)


def confirm_kinds(statement, actor, version: int, row_ids) -> Statement:
    """Confirm the kinds the parser guessed (C6). Confirming isn't a correction of the data."""
    with transaction.atomic():
        statement = _lock_statement(statement, actor, version)
        _require_in_review(statement)
        rows = list(statement.rows.filter(pk__in=row_ids, kind_needs_review=True))
        if len({str(r) for r in row_ids}) != len(rows):
            raise ValidationError({"rowIds": ["Some rows don't need their kind confirmed."]})
        for row in rows:
            _record(
                statement,
                actor,
                Correction.Action.KIND,
                row=row,
                field="kind",
                before=row.kind,
                after=row.kind,
            )
            row.kind_needs_review = False
            row.save(update_fields=["kind_needs_review"])
        return _recheck(statement)


# --- reprocess, participants, discard --------------------------------------------------------


def reprocess(statement, actor, version: int) -> Statement:
    """Re-read the kept PDF with the current parser. Only for a statement in review; the
    corrections made so far are dropped (and counted in the history)."""
    with transaction.atomic():
        statement = _lock_statement(statement, actor, version)
        _require_in_review(statement)
        with statement.pdf.open("rb") as handle:
            data = handle.read()
        extraction = read_statement(data)
        parsed = extraction.statement
        dropped = statement.corrections.exclude(action=Correction.Action.KIND).count()
        statement.corrections.all().delete()
        statement.rows.all().delete()
        statement.declared_totals = dict(parsed.declared_totals)
        statement.skipped_lines = [
            dataclasses.asdict(s) for s in StatementHeader.of(parsed).skipped
        ]
        statement.opening_balance_cents = parsed.opening_balance_cents
        statement.closing_balance_cents = parsed.closing_balance_cents
        statement.text_lines = extraction.text_lines
        statement.parser_version = PARSER_VERSION
        StatementRow.objects.bulk_create(
            StatementRow(
                statement=statement,
                position=i,
                date=t.date,
                transaction_date=t.transaction_date,
                description=t.description_raw,
                amount_cents=t.amount_cents,
                balance_cents=t.balance_cents,
                kind=t.kind.value,
                kind_needs_review=t.kind_needs_review,
                card_last4=t.card_last4 or "",
                page=t.page,
                line_index=t.line_index,
                source_text=t.source_text,
            )
            for i, t in enumerate(parsed.transactions)
        )
        _recheck(statement)
        first = statement.attempts.order_by("at", "id").first()
        _log_attempt(
            statement.group,
            actor,
            file_name=first.file_name if first else "",
            size=len(data),
            fingerprint=statement.fingerprint,
            result=(
                UploadAttempt.Result.VERIFIED
                if statement.status == Statement.Status.VERIFIED
                else UploadAttempt.Result.IN_REVIEW
            ),
            reason_code="reprocessed",
            checks_summary={**_checks_summary(statement.checks), "corrections_dropped": dropped},
            statement=statement,
        )
        return statement


def set_participants(
    statement, actor, version: int, member_ids, resolution: dict | None = None
) -> Statement:
    """Choose who shares this statement. Verified statements only; any of the group's members
    (inactive ones too), at least one. Changeable until it is finalised. A member who already
    holds shares can only be removed with a `resolution` for those shares (A10, S5):
    {"mode": "give", "memberId": ...} or {"mode": "unassign"}; see assignments.services."""
    from assignments import services as assignments  # noqa: PLC0415 (it imports this module)

    ids = {str(m) for m in member_ids}
    if not ids:
        raise ValidationError({"memberIds": ["Choose at least one member."]})
    with transaction.atomic():
        statement = _lock_statement(statement, actor, version)
        if statement.status == Statement.Status.IN_REVIEW:
            raise conflict(
                "statement_not_verified", "Verify the statement before choosing participants."
            )
        if statement.status == Statement.Status.FINALISED:
            raise conflict("statement_finalised", "This statement is finalised and can't change.")
        try:
            members = list(Member.objects.filter(group=statement.group, pk__in=ids))
        except (ValueError, DjangoValidationError):
            members = []
        if len(members) != len(ids):
            raise ValidationError({"memberIds": ["Choose members of this group."]})
        keep = {m.pk for m in members}
        have = set(statement.participants.values_list("member_id", flat=True))
        assignments.resolve_removed_members(statement, actor, have - keep, keep, resolution)
        statement.participants.exclude(member_id__in=keep).delete()
        # Added oldest member first: the order shares are split in (assignments.split).
        StatementParticipant.objects.bulk_create(
            StatementParticipant(statement=statement, member_id=m.pk)
            for m in sorted(members, key=lambda m: (m.created_at, m.pk))
            if m.pk in keep - have
        )
        statement.version += 1
        statement.save(update_fields=["version", "updated_at"])
        assignments.rebuild_suggestions(statement, actor)
        return statement


def discard(statement, actor) -> None:
    """Delete a statement, its rows, corrections, participants and PDF. The history keeps a
    line. A finalised statement can't be discarded."""
    with transaction.atomic():
        statement = _lock_statement(statement, actor, allow_archived=True)
        _discard(statement, actor, UploadAttempt.Result.DISCARDED)


def _discard(statement: Statement, actor, result: str) -> str:
    """Delete the statement and its file, and log it. Returns the original file name."""
    if statement.status == Statement.Status.FINALISED:
        raise conflict("statement_finalised", "This statement is finalised and can't be discarded.")
    first = statement.attempts.order_by("at", "id").first()
    file_name = first.file_name if first else ""
    storage, name = statement.pdf.storage, statement.pdf.name
    _log_attempt(
        statement.group,
        actor,
        file_name=file_name,
        size=first.size if first else 0,
        fingerprint=statement.fingerprint,
        result=result,
        checks_summary=_checks_summary(statement.checks),
    )
    try:
        statement.delete()
    except IntegrityError:  # pragma: no cover - cascades cover every child
        raise conflict("statement_in_use", "This statement can't be discarded.") from None
    transaction.on_commit(lambda: storage.delete(name))
    return file_name
