"""Assigning, skipping, categories, suggestions, undo and redo (A1 to A10, S1 to S6)."""

import pytest
from rest_framework.exceptions import NotFound, ValidationError

from accounts.tests.factories import make_user
from assignments import services
from assignments.models import AssignmentEvent, RowAssignment, ShareLine
from groups import services as group_services
from groups.models import GroupCard
from groups.tests.factories import make_group, make_member
from statements import services as statement_services
from statements.errors import StatementError
from statements.models import Statement

from .factories import make_assignable, make_card

pytestmark = pytest.mark.django_db


def ids(statement, n=3):
    """The first n rows that can be split (card payments never are)."""
    return list(statement.rows.exclude(kind="payment").values_list("pk", flat=True)[:n])


def state(row_id):
    a = RowAssignment.objects.filter(row_id=row_id).first()
    return (
        None
        if a is None
        else (a.status, {str(line.member_id): line.shares for line in a.lines.all()})
    )


def code(excinfo):
    return excinfo.value.code


# --- assign (A1, A2, S1) ----------------------------------------------------------------------


def test_assign_to_one_member_gives_all_the_shares_to_them():
    statement, group, (a, b) = make_assignable()
    row = ids(statement, 1)[0]
    services.assign(statement, group.owner, row_ids=[row], allocation={"member": str(b.pk)})
    assert state(row) == ("assigned", {str(b.pk): 1})


def test_combined_is_one_share_for_every_participant_stored_as_a_snapshot():
    statement, group, (a, b) = make_assignable()
    row = ids(statement, 1)[0]
    services.assign(statement, group.owner, row_ids=[row], allocation={"combined": True})
    assert state(row) == ("assigned", {str(a.pk): 1, str(b.pk): 1})
    # A later participant change never alters it: the lines stay as they were.
    c = make_member(group, name="Late")
    statement_services.set_participants(
        statement, group.owner, statement.version, [a.pk, b.pk, c.pk]
    )
    assert state(row) == ("assigned", {str(a.pk): 1, str(b.pk): 1})


def test_custom_shares_the_dinner_example():
    statement, group, (a, b) = make_assignable()
    row = ids(statement, 1)[0]
    services.assign(
        statement, group.owner, row_ids=[row], allocation={"shares": {str(a.pk): 9, str(b.pk): 1}}
    )
    assert state(row) == ("assigned", {str(a.pk): 9, str(b.pk): 1})


@pytest.mark.parametrize(
    "allocation",
    [
        None,
        {},
        {"shares": {}},
        {"shares": {"x": 1}},
        {"combined": False},
        {"member": "nobody"},
        {"shares": "no"},
        {"combined": True, "member": "x"},
    ],
)
def test_nonsense_allocations_are_refused(allocation):
    statement, group, _ = make_assignable()
    with pytest.raises(ValidationError):
        services.assign(statement, group.owner, row_ids=ids(statement, 1), allocation=allocation)
    assert not RowAssignment.objects.exists()


def test_shares_must_be_whole_positive_and_total_at_most_100():
    statement, group, (a, b) = make_assignable()
    for bad in (
        {str(a.pk): 0},
        {str(a.pk): -1},
        {str(a.pk): 1.5},
        {str(a.pk): True},
        {str(a.pk): 99, str(b.pk): 2},
    ):
        with pytest.raises(ValidationError):
            services.assign(
                statement, group.owner, row_ids=ids(statement, 1), allocation={"shares": bad}
            )
    services.assign(
        statement,
        group.owner,
        row_ids=ids(statement, 1),
        allocation={"shares": {str(a.pk): 99, str(b.pk): 1}},
    )


def test_only_participants_can_hold_shares():
    statement, group, (a, b) = make_assignable()
    outsider = make_member(group, name="Outsider")
    stranger = make_member(make_group())
    for who in (outsider, stranger):
        with pytest.raises(ValidationError):
            services.assign(
                statement,
                group.owner,
                row_ids=ids(statement, 1),
                allocation={"member": str(who.pk)},
            )


def test_rows_must_belong_to_the_statement():
    statement, group, (a, _) = make_assignable()
    other, other_group, (o, _) = make_assignable()
    for bad in ([other.rows.first().pk], [], [10**9], ["x"]):
        with pytest.raises(ValidationError):
            services.assign(statement, group.owner, row_ids=bad, allocation={"member": str(a.pk)})


def test_a_batch_is_at_most_500_distinct_rows():
    statement, group, (a, _) = make_assignable()
    row = ids(statement, 1)[0]
    with pytest.raises(ValidationError):
        services.assign(
            statement, group.owner, row_ids=[row, row], allocation={"member": str(a.pk)}
        )
    with pytest.raises(ValidationError):
        services.assign(
            statement, group.owner, row_ids=list(range(501)), allocation={"member": str(a.pk)}
        )


def test_assigning_needs_participants_and_a_verified_unfinalised_statement():
    group = make_group()
    from statements.tests.factories import make_statement

    bare = make_statement(group)
    with pytest.raises(StatementError) as e:
        services.assign(bare, group.owner, row_ids=ids(bare, 1), allocation={"combined": True})
    assert code(e) == "no_participants"

    statement, group, (a, _) = make_assignable()
    Statement.objects.filter(pk=statement.pk).update(status="in_review")
    with pytest.raises(StatementError) as e:
        services.assign(
            statement, group.owner, row_ids=ids(statement, 1), allocation={"member": str(a.pk)}
        )
    assert code(e) == "statement_not_verified"
    Statement.objects.filter(pk=statement.pk).update(status="finalised")
    with pytest.raises(StatementError) as e:
        services.assign(
            statement, group.owner, row_ids=ids(statement, 1), allocation={"member": str(a.pk)}
        )
    assert code(e) == "statement_finalised"


def test_an_archived_group_is_read_only():
    statement, group, (a, _) = make_assignable()
    group_services.archive_group(group, group.owner)
    with pytest.raises(StatementError) as e:
        services.assign(
            statement, group.owner, row_ids=ids(statement, 1), allocation={"member": str(a.pk)}
        )
    assert code(e) == "group_archived"


def test_the_first_change_moves_the_statement_to_assigning_and_it_stays():
    statement, group, (a, _) = make_assignable()
    assert statement.status == "verified"
    row = ids(statement, 1)
    services.assign(statement, group.owner, row_ids=row, allocation={"member": str(a.pk)})
    statement.refresh_from_db()
    assert statement.status == "assigning"
    services.undo(statement, group.owner)
    statement.refresh_from_db()
    assert statement.status == "assigning"


def test_a_stale_statement_version_is_refused():
    statement, group, (a, _) = make_assignable()
    with pytest.raises(StatementError) as e:
        services.assign(
            statement,
            group.owner,
            row_ids=ids(statement, 1),
            allocation={"member": str(a.pk)},
            version=statement.version - 1,
        )
    assert code(e) == "stale"


def test_stale_row_versions_are_refused_and_name_the_rows():
    statement, group, (a, b) = make_assignable()
    row = ids(statement, 1)
    services.assign(statement, group.owner, row_ids=row, allocation={"member": str(a.pk)})
    with pytest.raises(StatementError) as e:
        services.assign(
            statement,
            group.owner,
            row_ids=row,
            allocation={"member": str(b.pk)},
            row_versions={str(row[0]): 0},  # the other tab saw it unassigned
        )
    assert code(e) == "stale_rows"
    assert e.value.extra["rowIds"] == row
    services.assign(
        statement,
        group.owner,
        row_ids=row,
        allocation={"member": str(b.pk)},
        row_versions={str(row[0]): 1},
    )
    assert state(row[0]) == ("assigned", {str(b.pk): 1})


def test_other_peoples_statements_are_a_404_and_nothing_changes():
    statement, group, (a, _) = make_assignable()
    with pytest.raises(NotFound):
        services.assign(
            statement, make_user(), row_ids=ids(statement, 1), allocation={"member": str(a.pk)}
        )
    assert not RowAssignment.objects.exists()


def test_bulk_assign_is_one_batch_and_one_undo():
    statement, group, (a, _) = make_assignable()
    rows = ids(statement, 5)
    change = services.assign(statement, group.owner, row_ids=rows, allocation={"member": str(a.pk)})
    assert sorted(change.row_ids) == sorted(rows)
    assert AssignmentEvent.objects.filter(statement=statement).count() == 1
    services.undo(statement, group.owner)
    assert all(state(r) == ("unassigned", {}) or state(r) is None for r in rows)


def test_assigning_what_is_already_so_changes_and_logs_nothing():
    statement, group, (a, _) = make_assignable()
    row = ids(statement, 1)
    services.assign(statement, group.owner, row_ids=row, allocation={"member": str(a.pk)})
    change = services.assign(statement, group.owner, row_ids=row, allocation={"member": str(a.pk)})
    assert change.row_ids == []
    assert AssignmentEvent.objects.count() == 1
    assert RowAssignment.objects.get(row_id=row[0]).version == 1


# --- categories on rows (A3) ------------------------------------------------------------------


def test_category_is_independent_of_owner_and_assign_keeps_it_unless_told():
    statement, group, (a, b) = make_assignable()
    dining = next(c for c in services.list_categories(group.owner) if c.name == "Dining")
    row = ids(statement, 1)
    services.set_category(statement, group.owner, row_ids=row, category=str(dining.pk))
    assert RowAssignment.objects.get(row_id=row[0]).status == "unassigned"
    services.assign(statement, group.owner, row_ids=row, allocation={"member": str(a.pk)})
    assert RowAssignment.objects.get(row_id=row[0]).category_id == dining.pk
    services.assign(
        statement, group.owner, row_ids=row, allocation={"member": str(b.pk)}, category=None
    )
    assert RowAssignment.objects.get(row_id=row[0]).category_id is None


def test_only_your_own_unarchived_categories_can_be_used():
    statement, group, _ = make_assignable()
    mine = services.create_category(group.owner, "Pets")
    theirs = services.create_category(make_user(), "Theirs")
    for bad in (str(theirs.pk), "not-a-uuid"):
        with pytest.raises(ValidationError):
            services.set_category(statement, group.owner, row_ids=ids(statement, 1), category=bad)
    services.update_category(mine, group.owner, archived=True)
    with pytest.raises(ValidationError):
        services.set_category(
            statement, group.owner, row_ids=ids(statement, 1), category=str(mine.pk)
        )


def test_a_category_in_use_cannot_be_deleted_but_an_unused_one_can():
    statement, group, _ = make_assignable()
    used = services.create_category(group.owner, "Used")
    spare = services.create_category(group.owner, "Spare")
    services.set_category(statement, group.owner, row_ids=ids(statement, 1), category=str(used.pk))
    with pytest.raises(StatementError) as e:
        services.delete_category(used, group.owner)
    assert code(e) == "category_in_use"
    services.delete_category(spare, group.owner)
    with pytest.raises(NotFound):
        services.delete_category(used, make_user())


# --- skip (A4) --------------------------------------------------------------------------------


def test_skip_clears_shares_keeps_category_and_unskip_brings_it_back_unassigned():
    statement, group, (a, _) = make_assignable()
    cat = services.list_categories(group.owner)[0]
    row = ids(statement, 1)
    services.assign(
        statement, group.owner, row_ids=row, allocation={"member": str(a.pk)}, category=str(cat.pk)
    )
    services.skip(statement, group.owner, row_ids=row)
    assert state(row[0]) == ("skipped", {})
    assert RowAssignment.objects.get(row_id=row[0]).category_id == cat.pk
    services.unskip(statement, group.owner, row_ids=row)
    assert state(row[0]) == ("unassigned", {})
    assert not ShareLine.objects.exists()


def test_unskip_ignores_rows_that_are_not_skipped():
    statement, group, (a, _) = make_assignable()
    row = ids(statement, 1)
    services.assign(statement, group.owner, row_ids=row, allocation={"member": str(a.pk)})
    assert services.unskip(statement, group.owner, row_ids=row).row_ids == []
    assert state(row[0]) == ("assigned", {str(a.pk): 1})


# --- progress (A4: only assigned counts) ------------------------------------------------------


def test_progress_counts_only_assigned_and_equals_the_real_rows():
    statement, group, (a, _) = make_assignable()
    total = statement.rows.exclude(kind="payment").count()
    r = ids(statement, 6)
    services.assign(statement, group.owner, row_ids=r[:2], allocation={"member": str(a.pk)})
    services.skip(statement, group.owner, row_ids=r[2:3])
    make_card(group, "9001", default="member", default_member=a, confirmed=True)
    services.suggest_from_card_defaults(statement, group.owner)
    p = services.progress(statement)
    assert p["total"] == total
    assert p["assigned"] == 2 and p["skipped"] == 1
    assert p["suggested"] == RowAssignment.objects.filter(status="suggested").count() > 0
    assert p["assigned"] + p["suggested"] + p["skipped"] + p["unassigned"] == total


# --- suggestions from card defaults (A5, A6, K3, K5) ------------------------------------------


def test_card_defaults_make_unconfirmed_suggestions_for_that_cards_rows_only():
    statement, group, (a, b) = make_assignable()
    make_card(group, "9001", default="member", default_member=b, confirmed=True)
    make_card(group, "9002", default="combined", confirmed=True)
    services.suggest_from_card_defaults(statement, group.owner)
    for row in statement.rows.all():
        got = state(row.pk)
        if row.card_last4 == "9001":
            assert got == ("suggested", {str(b.pk): 1}), row.description
        elif row.card_last4 == "9002":
            assert got == ("suggested", {str(a.pk): 1, str(b.pk): 1})
        else:  # payments and credits carry the account's digits: no suggestion (A6)
            assert got is None
    assert services.progress(statement)["assigned"] == 0
    assert (
        RowAssignment.objects.filter(suggested_by="card_default").count()
        == RowAssignment.objects.count()
    )


def test_ask_each_time_cards_get_no_suggestion():
    statement, group, _ = make_assignable()
    make_card(group, "9001", default="ask")
    services.suggest_from_card_defaults(statement, group.owner)
    assert not RowAssignment.objects.exists()


def test_a_default_for_a_non_participant_is_dropped():
    statement, group, (a, b) = make_assignable()
    outsider = make_member(group, name="Outsider")
    make_card(group, "9001", default="member", default_member=outsider, confirmed=True)
    services.suggest_from_card_defaults(statement, group.owner)
    assert not RowAssignment.objects.exists()


def test_suggesting_again_never_touches_assigned_or_skipped_rows():
    statement, group, (a, b) = make_assignable()
    make_card(group, "9001", default="member", default_member=b, confirmed=True)
    first = next(r for r in statement.rows.all() if r.card_last4 == "9001")
    second = next(r for r in statement.rows.all() if r.card_last4 == "9001" and r.pk != first.pk)
    services.assign(statement, group.owner, row_ids=[first.pk], allocation={"member": str(a.pk)})
    services.skip(statement, group.owner, row_ids=[second.pk])
    services.suggest_from_card_defaults(statement, group.owner)
    assert state(first.pk) == ("assigned", {str(a.pk): 1})
    assert state(second.pk) == ("skipped", {})


def test_changing_a_default_and_suggesting_again_replaces_or_drops_old_suggestions():
    statement, group, (a, b) = make_assignable()
    card = make_card(group, "9001", default="member", default_member=a, confirmed=True)
    services.suggest_from_card_defaults(statement, group.owner)
    row = next(r for r in statement.rows.all() if r.card_last4 == "9001")
    assert state(row.pk) == ("suggested", {str(a.pk): 1})
    GroupCard.objects.filter(pk=card.pk).update(default_member=b)
    services.suggest_from_card_defaults(statement, group.owner)
    assert state(row.pk) == ("suggested", {str(b.pk): 1})
    GroupCard.objects.filter(pk=card.pk).update(default="ask", default_member=None)
    services.suggest_from_card_defaults(statement, group.owner)
    assert state(row.pk) == ("unassigned", {})


def test_accepting_makes_suggestions_count_one_by_one_or_all_at_once():
    statement, group, (a, b) = make_assignable()
    make_card(group, "9001", default="member", default_member=b, confirmed=True)
    services.suggest_from_card_defaults(statement, group.owner)
    suggested = list(
        RowAssignment.objects.filter(status="suggested").values_list("row_id", flat=True)
    )
    services.accept_suggestions(statement, group.owner, row_ids=suggested[:1])
    assert services.progress(statement)["assigned"] == 1
    services.accept_suggestions(statement, group.owner)
    p = services.progress(statement)
    assert p["assigned"] == len(suggested) and p["suggested"] == 0
    assert RowAssignment.objects.filter(suggested_by="card_default").count() == 0
    services.undo(statement, group.owner)  # the "accept all" batch
    assert services.progress(statement)["assigned"] == 1


def test_suggestions_are_made_when_participants_are_first_set():
    group = make_group()
    b = make_member(group, name="Bea")
    from statements.tests.factories import make_statement

    statement = make_statement(group)
    make_card(group, "9001", default="member", default_member=b, confirmed=True)
    statement_services.set_participants(statement, group.owner, statement.version, [b.pk])
    assert RowAssignment.objects.filter(status="suggested").exists()


# --- undo and redo (A8, S6) -------------------------------------------------------------------


def test_undo_restores_the_exact_previous_state_including_category_and_redo_replays():
    statement, group, (a, b) = make_assignable()
    cat = services.list_categories(group.owner)[0]
    other = services.list_categories(group.owner)[1]
    row = ids(statement, 2)
    services.assign(
        statement, group.owner, row_ids=row, allocation={"member": str(a.pk)}, category=str(cat.pk)
    )
    before = [(state(r), RowAssignment.objects.get(row_id=r).category_id) for r in row]
    services.assign(
        statement,
        group.owner,
        row_ids=row,
        allocation={"shares": {str(a.pk): 3, str(b.pk): 2}},
        category=str(other.pk),
    )
    after = [(state(r), RowAssignment.objects.get(row_id=r).category_id) for r in row]
    services.undo(statement, group.owner)
    assert [(state(r), RowAssignment.objects.get(row_id=r).category_id) for r in row] == before
    services.redo(statement, group.owner)
    assert [(state(r), RowAssignment.objects.get(row_id=r).category_id) for r in row] == after


def test_undo_walks_back_through_batches_and_redo_forward():
    statement, group, (a, b) = make_assignable()
    r = ids(statement, 1)
    services.assign(statement, group.owner, row_ids=r, allocation={"member": str(a.pk)})
    services.assign(statement, group.owner, row_ids=r, allocation={"member": str(b.pk)})
    services.skip(statement, group.owner, row_ids=r)
    services.undo(statement, group.owner)
    assert state(r[0]) == ("assigned", {str(b.pk): 1})
    services.undo(statement, group.owner)
    assert state(r[0]) == ("assigned", {str(a.pk): 1})
    services.redo(statement, group.owner)
    assert state(r[0]) == ("assigned", {str(b.pk): 1})
    services.redo(statement, group.owner)
    assert state(r[0]) == ("skipped", {})
    with pytest.raises(StatementError) as e:
        services.redo(statement, group.owner)
    assert code(e) == "nothing_to_redo"


def test_a_new_change_ends_the_redo_chain():
    statement, group, (a, b) = make_assignable()
    r = ids(statement, 1)
    services.assign(statement, group.owner, row_ids=r, allocation={"member": str(a.pk)})
    services.undo(statement, group.owner)
    assert services.history_flags(statement, group.owner) == {"canUndo": False, "canRedo": True}
    services.assign(statement, group.owner, row_ids=r, allocation={"member": str(b.pk)})
    assert services.history_flags(statement, group.owner) == {"canUndo": True, "canRedo": False}


def test_nothing_to_undo_is_a_409():
    statement, group, _ = make_assignable()
    with pytest.raises(StatementError) as e:
        services.undo(statement, group.owner)
    assert code(e) == "nothing_to_undo"


def test_undo_is_refused_when_a_row_changed_since_and_changes_nothing():
    statement, group, (a, b) = make_assignable()
    r = ids(statement, 1)
    services.assign(statement, group.owner, row_ids=r, allocation={"member": str(a.pk)})
    # Another device changed the row without going through this actor's stack.
    RowAssignment.objects.get(row_id=r[0]).lines.update(member=b)
    with pytest.raises(StatementError) as e:
        services.undo(statement, group.owner)
    assert code(e) == "stale_undo"
    assert state(r[0]) == ("assigned", {str(b.pk): 1})


def test_the_history_records_who_what_and_before_and_after_without_text():
    statement, group, (a, _) = make_assignable()
    r = ids(statement, 1)
    services.assign(statement, group.owner, row_ids=r, allocation={"member": str(a.pk)})
    event = AssignmentEvent.objects.get()
    assert event.actor == group.owner and event.kind == "assign" and event.row_ids == r
    assert event.before[str(r[0])]["status"] == "unassigned"
    assert event.after[str(r[0])] == {
        "status": "assigned",
        "categoryId": None,
        "suggestedBy": "",
        "shares": {str(a.pk): 1},
    }
    description = statement.rows.get(pk=r[0]).description
    assert description not in str(event.before) + str(event.after)


# --- participant changes (A10, S5) ------------------------------------------------------------


def holding(statement, group, a, b):
    rows = ids(statement, 3)
    services.assign(statement, group.owner, row_ids=rows[:2], allocation={"member": str(b.pk)})
    services.assign(
        statement,
        group.owner,
        row_ids=rows[2:],
        allocation={"shares": {str(a.pk): 2, str(b.pk): 3}},
    )
    return rows


def test_removing_a_member_who_holds_shares_needs_a_resolution_naming_them():
    statement, group, (a, b) = make_assignable()
    rows = holding(statement, group, a, b)
    statement.refresh_from_db()
    with pytest.raises(StatementError) as e:
        statement_services.set_participants(statement, group.owner, statement.version, [a.pk])
    assert code(e) == "members_hold_shares"
    assert e.value.extra["holders"] == [{"memberId": str(b.pk), "rows": 3}]
    assert state(rows[0]) == ("assigned", {str(b.pk): 1})  # nothing changed


def test_give_their_shares_to_someone_else():
    statement, group, (a, b) = make_assignable()
    rows = holding(statement, group, a, b)
    statement.refresh_from_db()
    statement_services.set_participants(
        statement,
        group.owner,
        statement.version,
        [a.pk],
        resolution={"mode": "give", "memberId": str(a.pk)},
    )
    assert state(rows[0]) == ("assigned", {str(a.pk): 1})
    assert state(rows[2]) == ("assigned", {str(a.pk): 5})  # their 3 added to the 2 already held


def test_or_unassign_those_rows():
    statement, group, (a, b) = make_assignable()
    rows = holding(statement, group, a, b)
    statement.refresh_from_db()
    statement_services.set_participants(
        statement, group.owner, statement.version, [a.pk], resolution={"mode": "unassign"}
    )
    assert all(state(r) == ("unassigned", {}) for r in rows)


def test_a_resolution_must_name_a_remaining_participant():
    statement, group, (a, b) = make_assignable()
    holding(statement, group, a, b)
    statement.refresh_from_db()
    for bad in (
        {"mode": "give", "memberId": str(b.pk)},
        {"mode": "give", "memberId": "nobody"},
        {"mode": "give"},
        {"mode": "dance"},
    ):
        with pytest.raises(ValidationError):
            statement_services.set_participants(
                statement, group.owner, statement.version, [a.pk], resolution=bad
            )


def test_removing_a_member_without_shares_needs_nothing_and_suggestions_are_dropped():
    statement, group, (a, b) = make_assignable()
    make_card(group, "9001", default="member", default_member=b, confirmed=True)
    services.suggest_from_card_defaults(statement, group.owner)
    assert RowAssignment.objects.filter(status="suggested").exists()
    statement.refresh_from_db()
    statement_services.set_participants(statement, group.owner, statement.version, [a.pk])
    assert not RowAssignment.objects.filter(status="suggested").exists()
    assert not ShareLine.objects.filter(member=b).exists()


def test_a_member_holding_shares_cannot_be_deleted_member_in_use():
    statement, group, (a, b) = make_assignable()
    holding(statement, group, a, b)
    with pytest.raises(group_services.Conflict) as e:
        group_services.delete_member(b, group.owner)
    assert e.value.detail["code"] == "member_in_use"


# --- refunds (A7) -----------------------------------------------------------------------------


def test_a_refund_is_offered_the_purchase_with_the_same_text_and_amount():
    from statements.extraction.model import Kind
    from statements.tests.factories import make_statement
    from statements.tests.synthetic import SynRow

    rows = [
        SynRow("04/12/2025", "03/12/2025", "9001", "ACME GROCER 0001", 4590, Kind.PURCHASE),
        SynRow("05/12/2025", "04/12/2025", "9001", "ACME GROCER 0001", 1000, Kind.PURCHASE),
        SynRow("06/12/2025", "05/12/2025", "9001", "acme  grocer 0001", -4590, Kind.REFUND),
        SynRow("07/12/2025", "06/12/2025", "9001", "NO MATCH SHOP", -777, Kind.REFUND),
    ]
    group = make_group()
    statement = make_statement(group, rows=rows)
    by_desc = {(r.description.lower(), r.amount_cents): r.pk for r in statement.rows.all()}
    found = services.refund_candidates(statement)
    refund = next(r for r in statement.rows.all() if r.amount_cents == -4590)
    purchase = next(r for r in statement.rows.all() if r.amount_cents == 4590)
    assert found == {refund.pk: purchase.pk}
    assert by_desc  # (every row has an id)


# --- summary: what each person owes for the statement's month ---------------------------------


def test_summary_adds_up_each_persons_share_and_is_complete_only_when_nothing_is_left():
    statement, group, (me, other) = make_assignable()
    rows = list(statement.rows.order_by("position"))
    purchases = [r for r in rows if r.kind == "purchase"][:3]
    services.assign(statement, group.owner, row_ids=[purchases[0].pk], allocation={"member": me.pk})
    services.assign(
        statement, group.owner, row_ids=[purchases[1].pk], allocation={"member": other.pk}
    )
    services.assign(
        statement, group.owner, row_ids=[purchases[2].pk], allocation={"combined": True}
    )
    s = services.summary(statement)
    people = {p["memberId"]: p for p in s["people"]}
    half = purchases[2].amount_cents
    mine = purchases[0].amount_cents + half // 2 + half % 2
    theirs = purchases[1].amount_cents + half // 2
    assert people[str(me.pk)]["totalCents"] == mine
    assert people[str(other.pk)]["totalCents"] == theirs
    assert people[str(me.pk)]["rowCount"] == 2
    assert s["complete"] is False
    assert s["month"] == statement.period_end.strftime("%Y-%m")
    assert [p["name"] for p in s["people"]][0] == me.name


def test_summary_is_complete_when_every_row_is_assigned_and_payments_are_kept_apart():
    statement, group, (me, other) = make_assignable()
    services.assign(
        statement,
        group.owner,
        row_ids=list(statement.rows.exclude(kind="payment").values_list("pk", flat=True)),
        allocation={"member": me.pk},
    )
    s = services.summary(statement)
    assert s["complete"] is True
    payments = sum(r.amount_cents for r in statement.rows.filter(kind="payment"))
    assert s["paymentsCents"] == payments
    everything = sum(r.amount_cents for r in statement.rows.exclude(kind="payment"))
    assert {p["memberId"]: p["totalCents"] for p in s["people"]}[str(me.pk)] == everything
    assert {p["memberId"]: p["totalCents"] for p in s["people"]}[str(other.pk)] == 0


def test_summary_reconciles_the_card_balance_with_what_is_split():
    statement, group, _ = make_assignable()
    s = services.summary(statement)
    spent = sum(r.amount_cents for r in statement.rows.exclude(kind="payment"))
    payments = sum(r.amount_cents for r in statement.rows.filter(kind="payment"))
    assert s["spentCents"] == spent
    assert s["openingBalanceCents"] == statement.opening_balance_cents
    assert s["closingBalanceCents"] == statement.closing_balance_cents
    # The statement's own arithmetic: opening + spending + payments (negative) = closing.
    assert s["openingBalanceCents"] + s["spentCents"] + payments == s["closingBalanceCents"]


def test_a_statement_with_assignments_and_history_can_be_discarded():
    statement, group, (a, b) = make_assignable()
    rows = ids(statement, 2)
    services.assign(statement, group.owner, row_ids=rows, allocation={"member": str(b.pk)})
    services.skip(statement, group.owner, row_ids=rows[:1])
    statement_services.discard(statement, group.owner)
    assert not Statement.objects.filter(pk=statement.pk).exists()
    assert not RowAssignment.objects.exists()
    assert not AssignmentEvent.objects.exists()
