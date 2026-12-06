"""Participants (P1 to P3, H2) and discarding (R2)."""

import pytest
from rest_framework.exceptions import ValidationError

from groups import services as group_services
from groups.tests.factories import make_group, make_member
from statements import services
from statements.errors import StatementError
from statements.models import Statement, StatementParticipant, UploadAttempt

from .factories import make_statement
from .test_corrections import damaged

pytestmark = pytest.mark.django_db


def verified():
    group = make_group()
    member = make_member(group, name="Alex")
    return make_statement(group), group, member


def test_participants_are_chosen_from_the_groups_members_once_verified():
    statement, group, member = verified()
    owner_member = group.members.get(user=group.owner)
    done = services.set_participants(
        statement, group.owner, statement.version, [owner_member.pk, member.pk]
    )
    assert set(done.participants.values_list("member_id", flat=True)) == {
        owner_member.pk,
        member.pk,
    }
    assert done.version == statement.version + 1


def test_participants_can_be_changed_and_inactive_members_can_be_ticked():
    statement, group, member = verified()
    group_services.set_member_active(member, group.owner, False)
    one = services.set_participants(statement, group.owner, statement.version, [member.pk])
    assert [p.member_id for p in one.participants.all()] == [member.pk]
    owner_member = group.members.get(user=group.owner)
    two = services.set_participants(one, group.owner, one.version, [owner_member.pk])
    assert [p.member_id for p in two.participants.all()] == [owner_member.pk]


def test_at_least_one_participant_is_needed():
    statement, group, _ = verified()
    with pytest.raises(ValidationError):
        services.set_participants(statement, group.owner, statement.version, [])


def test_only_the_groups_own_members_can_participate():
    statement, group, _ = verified()
    stranger = make_member(make_group())
    for bad in ([stranger.pk], ["not-a-uuid"]):
        with pytest.raises(ValidationError):
            services.set_participants(statement, group.owner, statement.version, bad)
    assert not StatementParticipant.objects.exists()


def test_a_statement_in_review_has_no_participants_yet():
    bad = make_statement(mutate=damaged("digit", 3))
    member = bad.group.members.get()
    with pytest.raises(StatementError) as caught:
        services.set_participants(bad, bad.group.owner, bad.version, [member.pk])
    assert caught.value.code == "statement_not_verified"


def test_a_finalised_statements_participants_never_change():
    statement, group, member = verified()
    Statement.objects.filter(pk=statement.pk).update(status="finalised")
    with pytest.raises(StatementError) as caught:
        services.set_participants(statement, group.owner, statement.version, [member.pk])
    assert caught.value.code == "statement_finalised"


def test_a_stale_participant_change_is_refused():
    statement, group, member = verified()
    services.set_participants(statement, group.owner, statement.version, [member.pk])
    with pytest.raises(StatementError) as caught:
        services.set_participants(statement, group.owner, statement.version, [member.pk])
    assert caught.value.code == "stale"


def test_a_member_who_took_part_can_only_be_deactivated_not_deleted():
    statement, group, member = verified()
    services.set_participants(statement, group.owner, statement.version, [member.pk])
    with pytest.raises(Exception) as caught:
        group_services.delete_member(member, group.owner)
    assert caught.value.detail["code"] == "member_in_use"
    group_services.set_member_active(member, group.owner, False)


# --- discard ---


def test_discarding_deletes_the_statement_rows_corrections_and_pdf(
    settings, django_capture_on_commit_callbacks
):
    bad = make_statement(mutate=damaged("digit", 3), name="mine.pdf")
    bad = services.edit_row(
        bad, bad.rows.get(position=3).pk, bad.group.owner, bad.version, amount_cents=1
    )
    stored = settings.PRIVATE_MEDIA_ROOT / bad.pdf.name
    assert stored.exists()
    with django_capture_on_commit_callbacks(execute=True):
        services.discard(bad, bad.group.owner)
    assert not Statement.objects.exists()
    assert not stored.exists()
    from statements.models import Correction, StatementRow

    assert not StatementRow.objects.exists() and not Correction.objects.exists()


def test_the_history_keeps_a_discarded_line_and_the_attempts():
    statement = make_statement(name="mine.pdf")
    services.discard(statement, statement.group.owner)
    results = list(UploadAttempt.objects.order_by("id").values_list("result", "file_name"))
    assert results == [("verified", "mine.pdf"), ("discarded", "mine.pdf")]
    assert all(a.statement_id is None for a in UploadAttempt.objects.all())


def test_a_finalised_statement_cannot_be_discarded():
    statement = make_statement()
    Statement.objects.filter(pk=statement.pk).update(status="finalised")
    with pytest.raises(StatementError) as caught:
        services.discard(statement, statement.group.owner)
    assert caught.value.code == "statement_finalised"
    assert Statement.objects.exists()


def test_a_statement_with_participants_can_be_discarded_then_the_member_deleted():
    statement, group, member = verified()
    services.set_participants(statement, group.owner, statement.version, [member.pk])
    services.discard(statement, group.owner)
    group_services.delete_member(member, group.owner)
