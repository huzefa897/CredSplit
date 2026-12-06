"""Correcting a statement in review (C1 to C6, V1, V2): every change re-runs all five checks
against the PDF's own text, and nothing but agreeing with the PDF verifies a statement."""

import dataclasses
from datetime import date

import pytest
from rest_framework.exceptions import NotFound, ValidationError

from accounts.tests.factories import make_user
from statements import services
from statements.errors import StatementError
from statements.models import Correction, Statement

from .factories import make_statement
from .test_mutations import MUTATIONS

pytestmark = pytest.mark.django_db


def damaged(name, i):
    return lambda txns: MUTATIONS[name](txns, i)


def failing(statement):
    return {c["name"] for c in statement.checks["checks"] if not c["passed"]}


def row_at(statement, i):
    return statement.rows.get(position=i)


def reload(statement):
    return Statement.objects.get(pk=statement.pk)


def edit(statement, row, **changes):
    return services.edit_row(
        statement, row.pk, statement.group.owner, reload(statement).version, **changes
    )


def original_rows(statement):
    """The synthetic statement's correct rows, as the parser read them."""
    return list(make_statement().rows.all())


# --- a damaged statement is in review, a clean one is verified (V1) ---


def test_a_clean_statement_is_verified_a_damaged_one_is_in_review():
    assert make_statement().status == Statement.Status.VERIFIED
    bad = make_statement(mutate=damaged("digit", 3))
    assert bad.status == Statement.Status.IN_REVIEW
    assert bad.verified_at is None
    assert "balance_chain" in failing(bad)


def test_the_failing_row_is_named_by_id():
    bad = make_statement(mutate=damaged("digit", 3))
    chain = next(c for c in bad.checks["checks"] if c["name"] == "balance_chain")
    assert chain["row_ids"] == [row_at(bad, 3).pk]


def test_the_unmatched_pdf_line_of_a_dropped_row_is_reported():
    bad = make_statement(mutate=damaged("drop", 3))
    [line] = services.unmatched_lines(bad)
    assert line.text.split()[0] == "04/12/2025" or line.text[:2].isdigit()
    coverage = next(c for c in bad.checks["checks"] if c["name"] == "coverage")
    assert coverage["unmatched_lines"][0]["line_index"] == line.line_index


# --- correcting a mutation back verifies; any other correction does not (acceptance) ---


AMOUNT_MUTATIONS = ["digit", "decimal_shift", "sign_flip"]
ROWS_TO_TRY = [0, 4, 9, 20]


@pytest.mark.parametrize("name", AMOUNT_MUTATIONS)
@pytest.mark.parametrize("i", ROWS_TO_TRY)
def test_an_amount_corrected_back_verifies_and_any_other_value_does_not(name, i):
    truth = original_rows(None)[i]
    bad = make_statement(mutate=damaged(name, i))
    assert bad.status == Statement.Status.IN_REVIEW
    wrong = edit(bad, row_at(bad, i), amount_cents=truth.amount_cents + 7)
    assert wrong.status == Statement.Status.IN_REVIEW
    fixed = edit(wrong, row_at(wrong, i), amount_cents=truth.amount_cents)
    assert fixed.status == Statement.Status.VERIFIED
    assert fixed.corrections_count == 2
    assert all(c["passed"] for c in fixed.checks["checks"])


@pytest.mark.parametrize("i", ROWS_TO_TRY)
def test_a_description_corrected_back_verifies(i):
    truth = original_rows(None)[i]
    bad = make_statement(mutate=damaged("description", i))
    assert bad.status == Statement.Status.IN_REVIEW
    assert "row_sanity" in failing(bad)
    wrong = edit(bad, row_at(bad, i), description="SOMETHING ELSE")
    assert wrong.status == Statement.Status.IN_REVIEW
    assert edit(wrong, row_at(wrong, i), description=truth.description).status == "verified"


@pytest.mark.parametrize("i", ROWS_TO_TRY)
def test_a_date_corrected_back_verifies(i):
    truth = original_rows(None)[i]
    bad = make_statement(mutate=damaged("date", i))
    assert bad.status == Statement.Status.IN_REVIEW
    wrong = edit(bad, row_at(bad, i), date=date(2025, 12, 31))
    assert wrong.status == Statement.Status.IN_REVIEW
    assert edit(wrong, row_at(wrong, i), date=truth.date).status == "verified"


@pytest.mark.parametrize("i", ROWS_TO_TRY)
def test_a_dropped_row_is_added_back_from_its_unmatched_line(i):
    truth = original_rows(None)[i]
    bad = make_statement(mutate=damaged("drop", i))
    assert bad.status == Statement.Status.IN_REVIEW
    [line] = services.unmatched_lines(bad)
    values = dict(
        kind_value=truth.kind,
        row_date=truth.date,
        description=truth.description,
        amount_cents=truth.amount_cents,
        balance_cents=truth.balance_cents,
        transaction_date=truth.transaction_date,
        card_last4=truth.card_last4,
        page=line.page,
        line_index=line.line_index,
    )
    owner = bad.group.owner
    wrong = services.add_row(
        bad, owner, bad.version, **{**values, "amount_cents": truth.amount_cents + 100}
    )
    assert wrong.status == Statement.Status.IN_REVIEW
    # the wrong row is removed, then the right one is added from the same line
    wrong = services.remove_row(wrong, row_at(wrong, i).pk, owner, wrong.version)
    fixed = services.add_row(wrong, owner, wrong.version, **values)
    assert fixed.status == Statement.Status.VERIFIED
    assert fixed.rows.get(position=i).origin == "added"
    assert fixed.rows.count() == len(original_rows(None))


@pytest.mark.parametrize("i", ROWS_TO_TRY)
def test_a_duplicated_row_is_removed(i):
    bad = make_statement(mutate=damaged("duplicate", i))
    assert bad.status == Statement.Status.IN_REVIEW
    fixed = services.remove_row(bad, row_at(bad, i + 1).pk, bad.group.owner, bad.version)
    assert fixed.status == Statement.Status.VERIFIED


def test_swapped_rows_are_removed_and_added_back():
    i = 4
    truth = original_rows(None)
    bad = make_statement(mutate=damaged("swap_next", i))
    assert bad.status == Statement.Status.IN_REVIEW
    assert "row_sanity" in failing(bad)
    owner = bad.group.owner
    for _ in range(2):
        bad = services.remove_row(bad, row_at(bad, i).pk, owner, bad.version)
    lines = {(ln.page, ln.line_index): ln for ln in services.unmatched_lines(bad)}
    assert len(lines) == 2
    for original in truth[i : i + 2]:
        bad = services.add_row(
            bad,
            owner,
            bad.version,
            page=original.page,
            line_index=original.line_index,
            kind_value=original.kind,
            row_date=original.date,
            description=original.description,
            amount_cents=original.amount_cents,
            balance_cents=original.balance_cents,
        )
    assert bad.status == Statement.Status.VERIFIED


def test_a_row_made_up_from_no_pdf_line_is_refused():
    bad = make_statement(mutate=damaged("drop", 3))
    with pytest.raises(ValidationError):
        services.add_row(
            bad,
            bad.group.owner,
            bad.version,
            page=1,
            line_index=0,
            kind_value="purchase",
            row_date=date(2025, 12, 5),
            description="INVENTED",
            amount_cents=100,
            balance_cents=100,
        )
    assert bad.rows.count() == len(original_rows(None)) - 1


def test_removing_a_real_row_cannot_make_a_statement_pass():
    good = make_statement()
    assert good.status == "verified"
    # a verified statement is locked; remove from a statement in review instead
    bad = make_statement(mutate=damaged("digit", 3))
    after = services.remove_row(bad, row_at(bad, 5).pk, bad.group.owner, bad.version)
    assert after.status == Statement.Status.IN_REVIEW
    assert "coverage" in failing(after)


def test_editing_a_phantom_row_to_agree_with_nothing_still_fails():
    # an edit that contradicts the row's own PDF text keeps failing (C3)
    bad = make_statement(mutate=damaged("digit", 3))
    truth = original_rows(None)[3]
    edited = edit(bad, row_at(bad, 3), amount_cents=truth.amount_cents + 5000, description="NEW")
    assert edited.status == Statement.Status.IN_REVIEW
    assert "row_sanity" in failing(edited)


# --- the record of corrections (C4) ---


def test_every_correction_records_before_after_who_and_when():
    truth = original_rows(None)[3]
    bad = make_statement(mutate=damaged("digit", 3))
    fixed = edit(bad, row_at(bad, 3), amount_cents=truth.amount_cents)
    [correction] = fixed.corrections.all()
    assert correction.action == Correction.Action.EDIT
    assert correction.field == "amount_cents"
    assert correction.before != truth.amount_cents
    assert correction.after == truth.amount_cents
    assert correction.actor == bad.group.owner
    assert correction.at is not None
    assert fixed.corrections_count == 1


def test_removing_a_row_keeps_its_values_in_the_record():
    bad = make_statement(mutate=damaged("duplicate", 3))
    row = row_at(bad, 4)
    fixed = services.remove_row(bad, row.pk, bad.group.owner, bad.version)
    [correction] = fixed.corrections.all()
    assert correction.action == "remove"
    assert correction.before["description"] == row.description
    assert correction.row is None  # the row is gone


def test_an_unchanged_value_is_not_a_correction():
    bad = make_statement(mutate=damaged("digit", 3))
    row = row_at(bad, 3)
    same = edit(bad, row, amount_cents=row.amount_cents)
    assert same.version == bad.version
    assert same.corrections.count() == 0


# --- kind review (C6) ---


def credit_with_unknown_kind(txns):
    """A credit the rules can't classify: its kind is a guess to confirm."""
    i = next(i for i, t in enumerate(txns) if t.amount_cents < 0)
    txns[i] = dataclasses.replace(txns[i], kind_needs_review=True)
    return txns


def test_a_guessed_kind_blocks_verification_until_it_is_confirmed():
    statement = make_statement(mutate=credit_with_unknown_kind)
    assert all(c["passed"] for c in statement.checks["checks"])
    assert statement.status == Statement.Status.IN_REVIEW
    flagged = list(statement.rows.filter(kind_needs_review=True))
    assert len(flagged) == 1
    done = services.confirm_kinds(
        statement, statement.group.owner, statement.version, [flagged[0].pk]
    )
    assert done.status == Statement.Status.VERIFIED
    assert done.corrections_count == 0  # confirming is not a correction of the data
    assert done.corrections.get().action == Correction.Action.KIND


def test_choosing_a_kind_also_confirms_it():
    statement = make_statement(mutate=credit_with_unknown_kind)
    flagged = statement.rows.get(kind_needs_review=True)
    done = edit(statement, flagged, kind="other")
    assert done.status == Statement.Status.VERIFIED
    assert done.corrections_count == 1
    assert done.rows.get(pk=flagged.pk).kind == "other"


def test_confirming_rows_that_need_no_review_is_refused():
    statement = make_statement(mutate=credit_with_unknown_kind)
    other = statement.rows.filter(kind_needs_review=False).first()
    with pytest.raises(ValidationError):
        services.confirm_kinds(statement, statement.group.owner, statement.version, [other.pk])


# --- declared totals (C5) ---


def statement_without_a_total(group=None):
    statement = make_statement(group)
    statement.declared_totals = {
        k: v for k, v in statement.declared_totals.items() if k != "debits"
    }
    Statement.objects.filter(pk=statement.pk).update(
        declared_totals=statement.declared_totals, status="in_review", verified_at=None
    )
    return reload(statement)


def test_a_total_the_parser_could_not_read_can_be_typed_in():
    statement = statement_without_a_total()
    truth = make_statement().declared_totals["debits"]
    owner = statement.group.owner
    wrong = services.set_declared_total(
        statement, owner, statement.version, name="debits", cents=truth + 1
    )
    assert wrong.status == Statement.Status.IN_REVIEW
    assert "declared_totals" in failing(wrong)
    with pytest.raises(StatementError) as caught:  # now it is on record, it can't be retyped
        services.set_declared_total(wrong, owner, wrong.version, name="debits", cents=truth)
    assert caught.value.code == "total_already_read"


def test_a_typed_total_that_agrees_with_the_rows_verifies_and_is_recorded():
    statement = statement_without_a_total()
    truth = make_statement().declared_totals["debits"]
    fixed = services.set_declared_total(
        statement, statement.group.owner, statement.version, name="debits", cents=truth
    )
    assert fixed.status == Statement.Status.VERIFIED
    [correction] = fixed.corrections.all()
    assert (correction.action, correction.field, correction.after) == ("total", "debits", truth)


def test_a_total_the_pdf_did_state_cannot_be_overwritten():
    bad = make_statement(mutate=damaged("digit", 3))
    with pytest.raises(StatementError) as caught:
        services.set_declared_total(bad, bad.group.owner, bad.version, name="debits", cents=1)
    assert caught.value.code == "total_already_read"


# --- locks, versions, access ---


def test_a_verified_statement_cannot_be_corrected():
    good = make_statement()
    with pytest.raises(StatementError) as caught:
        edit(good, row_at(good, 0), description="CHANGED")
    assert (caught.value.status_code, caught.value.code) == (409, "statement_locked")


def test_a_finalised_statement_cannot_be_corrected():
    good = make_statement()
    Statement.objects.filter(pk=good.pk).update(status="finalised")
    with pytest.raises(StatementError) as caught:
        edit(good, row_at(good, 0), description="CHANGED")
    assert caught.value.code == "statement_finalised"


def test_a_stale_version_is_refused():
    bad = make_statement(mutate=damaged("digit", 3))
    first = edit(bad, row_at(bad, 3), amount_cents=1)
    assert first.version == bad.version + 1
    with pytest.raises(StatementError) as caught:
        services.edit_row(bad, row_at(bad, 3).pk, bad.group.owner, bad.version, amount_cents=2)
    assert (caught.value.status_code, caught.value.code) == (409, "stale")


def test_another_persons_statement_is_not_found():
    bad = make_statement(mutate=damaged("digit", 3))
    stranger = make_user()
    row = row_at(bad, 3)
    for call in (
        lambda: services.edit_row(bad, row.pk, stranger, bad.version, amount_cents=1),
        lambda: services.remove_row(bad, row.pk, stranger, bad.version),
        lambda: services.confirm_kinds(bad, stranger, bad.version, []),
        lambda: services.reprocess(bad, stranger, bad.version),
        lambda: services.discard(bad, stranger),
        lambda: services.set_participants(bad, stranger, bad.version, []),
    ):
        with pytest.raises((NotFound, ValidationError)):
            call()
    assert Statement.objects.filter(pk=bad.pk).exists()


def test_a_row_of_another_statement_is_not_found():
    one = make_statement(mutate=damaged("digit", 3))
    two = make_statement(mutate=damaged("digit", 3))
    with pytest.raises(NotFound):
        services.edit_row(one, row_at(two, 3).pk, one.group.owner, one.version, amount_cents=1)


@pytest.mark.parametrize(
    "changes",
    [
        {"amount_cents": 4.5},
        {"amount_cents": True},
        {"amount_cents": 0},
        {"balance_cents": "12"},
        {"description": "   "},
        {"description": "x" * 501},
        {"date": "2025-12-05"},
        {"kind": "gift"},
        {"source_text": "anything"},
    ],
)
def test_invalid_edits_are_refused_and_change_nothing(changes):
    bad = make_statement(mutate=damaged("digit", 3))
    with pytest.raises(ValidationError):
        edit(bad, row_at(bad, 3), **changes)
    assert reload(bad).version == bad.version
    assert not bad.corrections.exists()


# --- re-reading with the current parser ---


def test_reprocess_rereads_the_pdf_and_drops_corrections():
    bad = make_statement()  # the stored PDF is fine; damage the stored rows afterwards
    row = row_at(bad, 3)
    row.amount_cents += 100
    row.save()
    Statement.objects.filter(pk=bad.pk).update(status="in_review")
    bad = services._recheck(reload(bad))
    assert bad.status == Statement.Status.IN_REVIEW
    fixed = services.reprocess(bad, bad.group.owner, bad.version)
    assert fixed.status == Statement.Status.VERIFIED
    assert fixed.corrections.count() == 0
    last = fixed.attempts.order_by("-at", "-id").first()
    assert last.reason_code == "reprocessed"


def test_a_verified_statement_is_not_reprocessed():
    good = make_statement()
    with pytest.raises(StatementError) as caught:
        services.reprocess(good, good.group.owner, good.version)
    assert caught.value.code == "statement_locked"


def test_reprocess_with_a_stale_version_is_refused_and_keeps_the_corrections():
    bad = make_statement(mutate=damaged("digit", 3))
    edited = edit(bad, row_at(bad, 3), description="CHANGED")
    with pytest.raises(StatementError) as caught:
        services.reprocess(edited, edited.group.owner, bad.version)  # loaded before the edit
    assert caught.value.code == "stale"
    assert reload(edited).corrections.count() == 1


# --- an archived group is read-only ---


def archive(statement):
    from django.utils import timezone

    statement.group.__class__.objects.filter(pk=statement.group_id).update(
        archived_at=timezone.now()
    )


def test_an_archived_groups_statement_cannot_be_changed_or_verified():
    bad = make_statement(mutate=damaged("digit", 3))
    row = row_at(bad, 3)
    archive(bad)
    owner, version = bad.group.owner, bad.version
    calls = [
        lambda: services.edit_row(bad, row.pk, owner, version, description="X"),
        lambda: services.remove_row(bad, row.pk, owner, version),
        lambda: services.set_declared_total(bad, owner, version, name="debits", cents=1),
        lambda: services.confirm_kinds(bad, owner, version, [row.pk]),
        lambda: services.set_participants(bad, owner, version, [bad.group.members.first().pk]),
        lambda: services.reprocess(bad, owner, version),
    ]
    for call in calls:
        with pytest.raises(Exception) as caught:
            call()
        assert getattr(caught.value, "code", None) == "group_archived", call
    after = reload(bad)
    assert after.version == version and after.status == Statement.Status.IN_REVIEW
    assert not after.corrections.exists()


def test_an_archived_groups_statement_can_still_be_discarded():
    bad = make_statement(mutate=damaged("digit", 3))
    archive(bad)
    services.discard(bad, bad.group.owner)
    assert not Statement.objects.filter(pk=bad.pk).exists()
