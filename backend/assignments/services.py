"""Assignment logic (docs/assignments.md). Every service is one transaction, scoped through
`groups_for_user` (another person's statement is a 404), and never logs statement text.

A row's state is a *snapshot*: status, category, suggestion source and shares per member. Every
change writes the snapshots before and after into one `AssignmentEvent` (a batch), which is what
undo, redo and the history are made of."""

import re
from dataclasses import dataclass

from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from django.db.models import Count
from django.utils import timezone
from rest_framework.exceptions import NotFound, ValidationError

from groups.models import GroupCard
from statements.errors import conflict
from statements.extraction.model import Kind
from statements.models import Statement, StatementParticipant, StatementRow
from statements.services import _lock_statement

from .models import AssignmentEvent, Category, RowAssignment, ShareLine
from .split import MAX_TOTAL_SHARES, split_cents

STARTER_CATEGORIES = (
    "Groceries",
    "Dining",
    "Transport",
    "Utilities",
    "Shopping",
    "Entertainment",
    "Travel",
    "Health",
    "Fees & interest",
    "Other",
)

MAX_CATEGORY_NAME = 40
MAX_ROWS_PER_CALL = 500
UNCHANGED = object()  # "leave the category as it is" (None means "no category")


# --- categories -------------------------------------------------------------------------------


def _clean_name(owner, name, *, exclude=None) -> str:
    name = " ".join(str(name or "").split())
    if not name or len(name) > MAX_CATEGORY_NAME:
        raise ValidationError({"name": [f"Enter a name of 1 to {MAX_CATEGORY_NAME} characters."]})
    taken = Category.objects.filter(owner=owner, name__iexact=name)
    if exclude is not None:
        taken = taken.exclude(pk=exclude.pk)
    if taken.exists():
        raise ValidationError({"name": ["You already have a category with this name."]})
    return name


def list_categories(owner, *, include_archived: bool = False) -> list[Category]:
    """The person's categories, seeding the starter list when they have none yet (archived ones
    count, so only someone who deleted every single one would be given the list again)."""
    if not Category.objects.filter(owner=owner).exists():
        _seed(owner)
    categories = Category.objects.filter(owner=owner)
    if not include_archived:
        categories = categories.filter(archived_at__isnull=True)
    return list(categories)


def _seed(owner) -> None:
    with transaction.atomic():
        Category.objects.bulk_create(
            Category(owner=owner, name=name, order=i) for i, name in enumerate(STARTER_CATEGORIES)
        )


def create_category(owner, name) -> Category:
    name = _clean_name(owner, name)
    last = Category.objects.filter(owner=owner).order_by("-order").first()
    return Category.objects.create(owner=owner, name=name, order=(last.order + 1) if last else 0)


def update_category(category, actor, *, name=None, archived=None) -> Category:
    with transaction.atomic():
        try:
            category = Category.objects.select_for_update().get(pk=category.pk, owner=actor)
        except Category.DoesNotExist:
            raise NotFound() from None
        if name is not None:
            category.name = _clean_name(actor, name, exclude=category)
        if archived is not None:
            category.archived_at = timezone.now() if archived else None
        category.save()
        return category


def delete_category(category, actor) -> None:
    """Only a category nothing uses can be deleted; the rest are archived (A3)."""
    with transaction.atomic():
        try:
            category = Category.objects.select_for_update().get(pk=category.pk, owner=actor)
        except Category.DoesNotExist:
            raise NotFound() from None
        if RowAssignment.objects.filter(category=category).exists():
            raise conflict("category_in_use", "Archive this category instead: it is in use.")
        category.delete()


# --- snapshots --------------------------------------------------------------------------------

EMPTY = {
    "status": RowAssignment.Status.UNASSIGNED,
    "categoryId": None,
    "suggestedBy": "",
    "shares": {},
}


def _snapshots(row_ids) -> dict[int, dict]:
    """Each row's current state as a plain dict (rows with no record are unassigned)."""
    found = {
        a.row_id: a
        for a in RowAssignment.objects.filter(row_id__in=row_ids).prefetch_related("lines")
    }
    return {
        row_id: _snapshot(found[row_id]) if row_id in found else dict(EMPTY, shares={})
        for row_id in row_ids
    }


def _snapshot(assignment: RowAssignment) -> dict:
    return {
        "status": assignment.status,
        "categoryId": str(assignment.category_id) if assignment.category_id else None,
        "suggestedBy": assignment.suggested_by,
        "shares": {str(line.member_id): line.shares for line in assignment.lines.all()},
    }


def _write(rows, snapshots: dict[int, dict]) -> None:
    """Make each row's stored state equal its snapshot."""
    existing = {a.row_id: a for a in RowAssignment.objects.filter(row__in=rows)}
    for row in rows:
        snap = snapshots[row.pk]
        assignment = existing.get(row.pk)
        if assignment is None:
            assignment = RowAssignment(row=row)
        else:
            assignment.version += 1
        assignment.status = snap["status"]
        assignment.category_id = snap["categoryId"]
        assignment.suggested_by = snap["suggestedBy"]
        assignment.save()
        assignment.lines.all().delete()
        ShareLine.objects.bulk_create(
            ShareLine(assignment=assignment, member_id=member_id, shares=count)
            for member_id, count in snap["shares"].items()
        )


# --- guards -----------------------------------------------------------------------------------


def _lock(statement, actor, version) -> Statement:
    """Lock the statement for a change (404 unless the actor's, 409 if archived or stale)."""
    locked = _lock_statement(statement, actor, version)
    if locked.status == Statement.Status.IN_REVIEW:
        raise conflict("statement_not_verified", "Verify the statement before assigning it.")
    if locked.status == Statement.Status.FINALISED:
        raise conflict("statement_finalised", "This statement is finalised and can't change.")
    return locked


def _participants(statement) -> list[str]:
    """The statement's participants as strings, in the fixed order every split uses."""
    ids = StatementParticipant.objects.filter(statement=statement).order_by("pk")
    return [str(pk) for pk in ids.values_list("member_id", flat=True)]


def _rows(statement, row_ids) -> list[StatementRow]:
    ids = list(row_ids) if row_ids is not None else []
    if not ids or len(ids) > MAX_ROWS_PER_CALL or len(set(ids)) != len(ids):
        raise ValidationError({"rowIds": [f"Choose 1 to {MAX_ROWS_PER_CALL} different rows."]})
    try:
        rows = list(StatementRow.objects.filter(statement=statement, pk__in=ids))
    except (ValueError, TypeError):
        rows = []
    if len(rows) != len(ids):
        raise ValidationError({"rowIds": ["Choose rows of this statement."]})
    if any(r.kind == Kind.PAYMENT for r in rows):
        raise ValidationError({"rowIds": ["Payments to the card are not split."]})
    return rows


def _check_versions(rows, row_versions) -> None:
    """Optional per-row versions the client last saw: a row someone changed since is refused."""
    if not row_versions:
        return
    current = dict(RowAssignment.objects.filter(row__in=rows).values_list("row_id", "version"))
    stale = [r.pk for r in rows if current.get(r.pk, 0) != int(row_versions.get(str(r.pk), 0))]
    if stale:
        raise conflict(
            "stale_rows",
            "Some of these transactions changed somewhere else. Reload to see the latest.",
            rowIds=stale,
        )


def shares_from(statement, allocation) -> dict[str, int]:
    """Turn an allocation into {member id: shares}, or refuse it (S1, A2). Forms:
    {"combined": true}, {"member": id} (all shares to one member) or {"shares": {id: n}}."""
    people = _participants(statement)
    if not people:
        raise conflict("no_participants", "Choose who shares this statement first.")
    if not isinstance(allocation, dict):
        raise ValidationError({"allocation": ["Choose who owns this."]})
    if allocation.get("combined") is True and len(allocation) == 1:
        return dict.fromkeys(people, 1)
    if set(allocation) == {"member"}:
        who = str(allocation["member"])
        if who not in people:
            raise ValidationError({"allocation": ["Choose a participant of this statement."]})
        return {who: 1}
    if set(allocation) == {"shares"} and isinstance(allocation["shares"], dict):
        held = {str(k): v for k, v in allocation["shares"].items()}
        for member_id, count in held.items():
            if member_id not in people:
                raise ValidationError({"allocation": ["Choose participants of this statement."]})
            if isinstance(count, bool) or not isinstance(count, int) or count < 1:
                raise ValidationError({"allocation": ["Shares are whole numbers from 1."]})
        total = sum(held.values())
        if not held or total > MAX_TOTAL_SHARES:
            raise ValidationError(
                {"allocation": [f"Give out between 1 and {MAX_TOTAL_SHARES} shares in all."]}
            )
        return {m: held[m] for m in people if m in held}
    raise ValidationError({"allocation": ["Choose who owns this."]})


def preview_split(statement, amount_cents: int, allocation) -> dict:
    """What an allocation would give each holder of `amount_cents`, by the one split function,
    without writing anything: the split table's live amounts. Refuses what `assign` refuses."""
    shares = shares_from(statement, allocation)
    parts = split_cents(amount_cents, list(shares.items()))
    return {
        "parts": [
            {"memberId": member_id, "shares": count, "amountCents": parts[member_id]}
            for member_id, count in shares.items()
        ],
        "allocatedCents": sum(parts.values()),
    }


def _category_id(actor, category) -> str | None:
    if category is None:
        return None
    try:
        found = Category.objects.get(pk=category, owner=actor)
    except (Category.DoesNotExist, ValueError, DjangoValidationError):  # none, or not a uuid
        raise ValidationError({"categoryId": ["Choose one of your categories."]}) from None
    if found.archived_at is not None:
        raise ValidationError({"categoryId": ["This category is archived."]})
    return str(found.pk)


# --- recording a change -----------------------------------------------------------------------


@dataclass
class Change:
    """What a service changed: the rows (re-read, with their new state) and the statement."""

    statement: Statement
    row_ids: list[int]


def _record(statement, actor, kind, rows, new: dict[int, dict], *, undoable=True) -> Change:
    """Write `new` snapshots for `rows` and log them as one batch. Rows that would not change
    are left alone; with no changes at all nothing is logged."""
    before = _snapshots([r.pk for r in rows])
    changed = [r for r in rows if before[r.pk] != new[r.pk]]
    if not changed:
        return Change(statement, [])
    _write(changed, new)
    if undoable:  # a new change ends the redo chain
        AssignmentEvent.objects.filter(
            statement=statement, actor=actor, state=AssignmentEvent.State.UNDONE
        ).update(state=AssignmentEvent.State.CLOSED)
    AssignmentEvent.objects.create(
        statement=statement,
        actor=actor,
        kind=kind,
        state=AssignmentEvent.State.APPLIED if undoable else AssignmentEvent.State.CLOSED,
        row_ids=[r.pk for r in changed],
        before={str(r.pk): before[r.pk] for r in changed},
        after={str(r.pk): new[r.pk] for r in changed},
    )
    return Change(statement, [r.pk for r in changed])


def _started(statement) -> None:
    """The first change moves a verified statement to assigning; clearing never moves it back."""
    if statement.status == Statement.Status.VERIFIED:
        statement.status = Statement.Status.ASSIGNING
        statement.save(update_fields=["status", "updated_at"])


# --- the actions ------------------------------------------------------------------------------


def assign(
    statement,
    actor,
    *,
    row_ids,
    allocation,
    category=UNCHANGED,
    version=None,
    row_versions=None,
) -> Change:
    """Give rows an owner by shares (and optionally a category): assigned, any earlier suggestion
    replaced. One call, one undoable batch, however many rows."""
    with transaction.atomic():
        locked = _lock(statement, actor, version)
        rows = _rows(locked, row_ids)
        shares = shares_from(locked, allocation)
        category_id = UNCHANGED if category is UNCHANGED else _category_id(actor, category)
        _check_versions(rows, row_versions)
        current = _snapshots([r.pk for r in rows])
        new = {
            r.pk: {
                "status": RowAssignment.Status.ASSIGNED,
                "categoryId": current[r.pk]["categoryId"]
                if category_id is UNCHANGED
                else category_id,
                "suggestedBy": "",
                "shares": dict(shares),
            }
            for r in rows
        }
        change = _record(locked, actor, AssignmentEvent.Kind.ASSIGN, rows, new)
        _started(locked)
        return change


def skip(statement, actor, *, row_ids, version=None, row_versions=None) -> Change:
    """Set rows aside to come back to: their shares are cleared, their category kept."""
    with transaction.atomic():
        locked = _lock(statement, actor, version)
        rows = _rows(locked, row_ids)
        _check_versions(rows, row_versions)
        current = _snapshots([r.pk for r in rows])
        new = {
            r.pk: {
                **current[r.pk],
                "status": RowAssignment.Status.SKIPPED,
                "suggestedBy": "",
                "shares": {},
            }
            for r in rows
        }
        change = _record(locked, actor, AssignmentEvent.Kind.SKIP, rows, new)
        _started(locked)
        return change


def unskip(statement, actor, *, row_ids, version=None, row_versions=None) -> Change:
    """Bring skipped rows back as unassigned (rows that are not skipped are left alone)."""
    with transaction.atomic():
        locked = _lock(statement, actor, version)
        rows = _rows(locked, row_ids)
        _check_versions(rows, row_versions)
        current = _snapshots([r.pk for r in rows])
        new = {
            r.pk: (
                {**current[r.pk], "status": RowAssignment.Status.UNASSIGNED}
                if current[r.pk]["status"] == RowAssignment.Status.SKIPPED
                else current[r.pk]
            )
            for r in rows
        }
        return _record(locked, actor, AssignmentEvent.Kind.UNSKIP, rows, new)


def set_category(statement, actor, *, row_ids, category, version=None, row_versions=None) -> Change:
    """Set (or clear, with None) the category of rows, whatever their status (A3)."""
    with transaction.atomic():
        locked = _lock(statement, actor, version)
        rows = _rows(locked, row_ids)
        category_id = _category_id(actor, category)
        _check_versions(rows, row_versions)
        current = _snapshots([r.pk for r in rows])
        new = {r.pk: {**current[r.pk], "categoryId": category_id} for r in rows}
        change = _record(locked, actor, AssignmentEvent.Kind.CATEGORY, rows, new)
        _started(locked)
        return change


def accept_suggestions(statement, actor, *, row_ids=None, version=None) -> Change:
    """Confirm suggestions: the given rows, or every suggested row when `row_ids` is None (A5)."""
    with transaction.atomic():
        locked = _lock(statement, actor, version)
        if row_ids is None:
            suggested = RowAssignment.objects.filter(
                row__statement=locked, status=RowAssignment.Status.SUGGESTED
            ).values_list("row_id", flat=True)
            rows = list(StatementRow.objects.filter(pk__in=list(suggested)))
        else:
            rows = _rows(locked, row_ids)
        current = _snapshots([r.pk for r in rows])
        new = {
            r.pk: (
                {**current[r.pk], "status": RowAssignment.Status.ASSIGNED, "suggestedBy": ""}
                if current[r.pk]["status"] == RowAssignment.Status.SUGGESTED
                else current[r.pk]
            )
            for r in rows
        }
        change = _record(locked, actor, AssignmentEvent.Kind.ACCEPT, rows, new)
        _started(locked)
        return change


# --- suggestions from card defaults -----------------------------------------------------------


def _suggest(statement, actor) -> Change:
    """Build suggestions from the group's card defaults for rows nobody has settled (K3, K5, A6).
    The statement must already be locked. Suggestions that no longer hold are dropped."""
    people = _participants(statement)
    group = statement.group
    defaults: dict[str, dict[str, int]] = {}
    for card in GroupCard.objects.filter(group=group).exclude(default=GroupCard.Default.ASK):
        if card.default == GroupCard.Default.COMBINED:
            defaults[card.last4] = dict.fromkeys(people, 1)
        elif str(card.default_member_id) in people:  # a default for a non-participant is dropped
            defaults[card.last4] = {str(card.default_member_id): 1}
    rows = list(StatementRow.objects.filter(statement=statement))
    current = _snapshots([r.pk for r in rows])
    touched, new = [], {}
    for row in rows:
        state = current[row.pk]
        if state["status"] in (RowAssignment.Status.ASSIGNED, RowAssignment.Status.SKIPPED):
            continue
        wanted = None
        is_card = row.card_last4 and row.card_last4 != group.account_last4
        if people and is_card and row.kind != Kind.PAYMENT:
            wanted = defaults.get(row.card_last4)
        if wanted:
            target = {
                **state,
                "status": RowAssignment.Status.SUGGESTED,
                "suggestedBy": RowAssignment.Source.CARD_DEFAULT,
                "shares": dict(wanted),
            }
        elif state["status"] == RowAssignment.Status.SUGGESTED:
            target = {
                **state,
                "status": RowAssignment.Status.UNASSIGNED,
                "suggestedBy": "",
                "shares": {},
            }
        else:
            continue
        touched.append(row)
        new[row.pk] = target
    return _record(statement, actor, AssignmentEvent.Kind.SUGGEST, touched, new, undoable=False)


def rebuild_suggestions(statement, actor) -> Change:
    """Called by set_participants once the new participants are saved (statement locked)."""
    return _suggest(statement, actor)


def resolve_removed_members(statement, actor, removed, remaining, resolution) -> None:
    """Before participants are removed: whoever holds shares must have them dealt with (S5).
    Their suggestions are not holdings and simply go (K5, in rebuild_suggestions). Called by
    statements.services.set_participants, inside its transaction, with the statement locked."""
    removed = {str(pk) for pk in removed}
    remaining = {str(pk) for pk in remaining}
    if not removed:
        return
    held = ShareLine.objects.filter(
        assignment__row__statement=statement,
        assignment__status=RowAssignment.Status.ASSIGNED,
        member_id__in=removed,
    )
    counts = dict(held.values_list("member_id").annotate(n=Count("assignment")))
    if not counts:
        return
    if resolution is None:
        raise conflict(
            "members_hold_shares",
            "Some transactions belong to people you are removing. Choose what to do with them.",
            holders=[{"memberId": str(m), "rows": n} for m, n in sorted(counts.items(), key=str)],
        )
    mode = resolution.get("mode") if isinstance(resolution, dict) else None
    target = str(resolution.get("memberId", "")) if mode == "give" else ""
    if mode not in ("give", "unassign") or (mode == "give" and target not in remaining):
        raise ValidationError(
            {"resolution": ["Give the shares to a participant who stays, or unassign them."]}
        )
    rows = list(
        StatementRow.objects.filter(
            statement=statement, assignment__lines__member_id__in=removed
        ).distinct()
    )
    current = _snapshots([r.pk for r in rows])
    new = {}
    for row in rows:
        snap = current[row.pk]
        shares = dict(snap["shares"])
        moved = sum(n for m, n in shares.items() if m in removed)
        for m in removed:
            shares.pop(m, None)
        if snap["status"] != RowAssignment.Status.ASSIGNED:
            new[row.pk] = {**snap, "shares": shares}
        elif mode == "give":
            shares[target] = shares.get(target, 0) + moved
            ordered = {m: shares[m] for m in _participants(statement) if m in shares}
            new[row.pk] = {**snap, "shares": ordered}
        else:
            new[row.pk] = {**snap, "status": RowAssignment.Status.UNASSIGNED, "shares": {}}
    _record(statement, actor, AssignmentEvent.Kind.PARTICIPANTS, rows, new, undoable=False)


def suggest_from_card_defaults(statement, actor, *, version=None) -> Change:
    """Rebuild suggestions from the card defaults (they never count until accepted)."""
    with transaction.atomic():
        locked = _lock(statement, actor, version)
        return _suggest(locked, actor)


# --- undo and redo ----------------------------------------------------------------------------


def _stack(statement, actor, state):
    return AssignmentEvent.objects.filter(statement=statement, actor=actor, state=state)


def history_flags(statement, actor) -> dict:
    return {
        "canUndo": _stack(statement, actor, AssignmentEvent.State.APPLIED).exists(),
        "canRedo": _stack(statement, actor, AssignmentEvent.State.UNDONE).exists(),
    }


def _replay(statement, actor, event, expected_key, target_key, kind) -> Change:
    rows = list(StatementRow.objects.filter(statement=statement, pk__in=event.row_ids))
    expected = {int(k): v for k, v in getattr(event, expected_key).items()}
    target = {int(k): v for k, v in getattr(event, target_key).items()}
    current = _snapshots([r.pk for r in rows])
    if len(rows) != len(event.row_ids) or any(current[r.pk] != expected[r.pk] for r in rows):
        raise conflict(
            "stale_undo", "These transactions changed since, so this can't be undone safely."
        )
    _write(rows, target)
    AssignmentEvent.objects.create(
        statement=statement,
        actor=actor,
        kind=kind,
        state=AssignmentEvent.State.CLOSED,
        row_ids=[r.pk for r in rows],
        before={str(k): v for k, v in current.items()},
        after={str(k): v for k, v in target.items()},
    )
    return Change(statement, [r.pk for r in rows])


def undo(statement, actor, *, version=None) -> Change:
    """Put the latest batch back exactly as it was, category included (S6). Refused (409
    stale_undo) if any of its rows changed since."""
    with transaction.atomic():
        locked = _lock(statement, actor, version)
        event = _stack(locked, actor, AssignmentEvent.State.APPLIED).order_by("-at", "-id").first()
        if event is None:
            raise conflict("nothing_to_undo", "There is nothing to undo.")
        change = _replay(locked, actor, event, "after", "before", AssignmentEvent.Kind.UNDO)
        event.state = AssignmentEvent.State.UNDONE
        event.undone_at = timezone.now()
        event.save(update_fields=["state", "undone_at"])
        return change


def redo(statement, actor, *, version=None) -> Change:
    """Do the batch that was undone last again."""
    with transaction.atomic():
        locked = _lock(statement, actor, version)
        event = (
            _stack(locked, actor, AssignmentEvent.State.UNDONE)
            .order_by("-undone_at", "-id")
            .first()
        )
        if event is None:
            raise conflict("nothing_to_redo", "There is nothing to redo.")
        change = _replay(locked, actor, event, "before", "after", AssignmentEvent.Kind.REDO)
        event.state = AssignmentEvent.State.APPLIED
        event.undone_at = None
        event.save(update_fields=["state", "undone_at"])
        return change


# --- progress, refunds ------------------------------------------------------------------------


def progress(statement) -> dict:
    """The real counts, always worked out from the rows (never stored)."""
    # Card payments are not expenses: they are never split, so they are not part of the count.
    total = StatementRow.objects.filter(statement=statement).exclude(kind=Kind.PAYMENT).count()
    counts = dict(
        RowAssignment.objects.filter(row__statement=statement)
        .exclude(row__kind=Kind.PAYMENT)
        .values_list("status")
        .annotate(n=Count("pk"))
        .values_list("status", "n")
    )
    assigned = counts.get(RowAssignment.Status.ASSIGNED, 0)
    suggested = counts.get(RowAssignment.Status.SUGGESTED, 0)
    skipped = counts.get(RowAssignment.Status.SKIPPED, 0)
    return {
        "total": total,
        "assigned": assigned,
        "suggested": suggested,
        "skipped": skipped,
        "unassigned": total - assigned - suggested - skipped,
    }


def summary(statement) -> dict:
    """What each person owes for this statement (the month it closes in): the sum of their
    shares of every assigned row, worked out from the stored share lines with `split_cents`.
    Card payments are not expenses, so they are reported apart (phase 05, C5). The card's own
    balances are reported too, so the totals can be reconciled with the statement."""
    participants = list(
        StatementParticipant.objects.filter(statement=statement)
        .select_related("member")
        .order_by("pk")
    )
    totals = {p.member_id: {"total": 0, "rows": 0} for p in participants}
    assigned = (
        RowAssignment.objects.filter(row__statement=statement, status=RowAssignment.Status.ASSIGNED)
        .exclude(row__kind=Kind.PAYMENT)
        .select_related("row")
        .prefetch_related("lines")
    )
    for assignment in assigned:
        lines = sorted(assignment.lines.all(), key=lambda line: list(totals).index(line.member_id))
        parts = split_cents(
            assignment.row.amount_cents, [(ln.member_id, ln.shares) for ln in lines]
        )
        for member_id, cents in parts.items():
            totals[member_id]["total"] += cents
            totals[member_id]["rows"] += 1
    counts = progress(statement)
    payments = sum(
        StatementRow.objects.filter(statement=statement, kind=Kind.PAYMENT).values_list(
            "amount_cents", flat=True
        )
    )
    # Everything that is split, assigned or not: with the opening balance and the payments it
    # adds up to the closing balance, which is why the people's totals differ from that balance.
    spent = sum(
        StatementRow.objects.filter(statement=statement)
        .exclude(kind=Kind.PAYMENT)
        .values_list("amount_cents", flat=True)
    )
    return {
        "month": statement.period_end.strftime("%Y-%m"),
        "periodStart": statement.period_start.isoformat(),
        "periodEnd": statement.period_end.isoformat(),
        "complete": counts["total"] > 0 and counts["assigned"] == counts["total"],
        "progress": counts,
        "paymentsCents": payments,
        "spentCents": spent,
        "openingBalanceCents": statement.opening_balance_cents,
        "closingBalanceCents": statement.closing_balance_cents,
        "people": [
            {
                "memberId": str(p.member_id),
                "name": p.member.name,
                "totalCents": totals[p.member_id]["total"],
                "rowCount": totals[p.member_id]["rows"],
            }
            for p in participants
        ],
    }


def _normal(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip().casefold()


def refund_candidates(statement) -> dict[int, int]:
    """{refund row id: the purchase it likely reverses} (A7): the same description and the same
    amount, the latest such purchase before the refund. Only offered, never applied."""
    rows = list(StatementRow.objects.filter(statement=statement).order_by("position"))
    purchases: dict[tuple[str, int], list[StatementRow]] = {}
    for row in rows:
        if row.kind == Kind.PURCHASE and row.amount_cents > 0:
            purchases.setdefault((_normal(row.description), row.amount_cents), []).append(row)
    found = {}
    for row in rows:
        if row.kind != Kind.REFUND or row.amount_cents >= 0:
            continue
        options = purchases.get((_normal(row.description), -row.amount_cents), [])
        before = [p for p in options if p.position < row.position]
        pick = before[-1] if before else (options[0] if options else None)
        if pick:
            found[row.pk] = pick.pk
    return found


def amounts(statement, rows_with_shares) -> dict:
    """Preview of each holder's cents for a row: the one split function (S2)."""
    return {
        row.pk: split_cents(row.amount_cents, list(shares.items()))
        for row, shares in rows_with_shares
        if shares
    }
