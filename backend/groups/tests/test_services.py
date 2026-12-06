import pytest
from rest_framework.exceptions import ValidationError

from accounts.tests.factories import make_user
from groups import services
from groups.models import GroupActivity, Member
from groups.services import Conflict
from groups.tests.factories import make_group, make_member

pytestmark = pytest.mark.django_db


def code(exc_info):
    return exc_info.value.detail["code"]


def test_create_group_adds_the_owner_as_first_member_and_records_it():
    owner = make_user(name="Sam Example")
    group = services.create_group(owner, "  Flat   12 ", "Australia/Sydney")

    assert group.name == "Flat 12"
    [member] = group.members.all()
    assert (member.name, member.user, member.is_active, member.is_owner) == (
        "Sam Example",
        owner,
        True,
        True,
    )
    assert list(GroupActivity.objects.values_list("action", flat=True)) == ["group_created"]


def test_owner_without_a_name_is_called_me_never_their_email():
    group = services.create_group(make_user(name=""), "Flat", "UTC")
    assert group.members.get().name == "Me"


def test_group_names_are_unique_per_owner_among_active_groups_ignoring_case():
    owner = make_user()
    services.create_group(owner, "Flat", "UTC")
    with pytest.raises(ValidationError):
        services.create_group(owner, "flat", "UTC")
    services.create_group(make_user(), "Flat", "UTC")


def test_invalid_time_zone_is_rejected():
    with pytest.raises(Exception, match="time zone"):
        services.create_group(make_user(), "Flat", "Mars/Olympus")


def test_archived_group_is_read_only_and_can_be_restored():
    group = make_group()
    services.archive_group(group, group.owner)

    assert group.is_archived
    with pytest.raises(Conflict) as exc:
        services.update_group(group, group.owner, name="New")
    assert code(exc) == "group_archived"
    with pytest.raises(Conflict) as exc:
        services.add_member(group, group.owner, "Alex")
    assert code(exc) == "group_archived"

    services.restore_group(group, group.owner)
    assert not group.is_archived


def test_restore_conflicts_when_an_active_group_took_the_name():
    owner = make_user()
    old = make_group(owner, name="Flat")
    services.archive_group(old, owner)
    make_group(owner, name="Flat")

    with pytest.raises(Conflict) as exc:
        services.restore_group(old, owner)
    assert code(exc) == "name_taken"


def test_add_and_rename_member_reject_duplicate_names_ignoring_case():
    group = make_group()
    alex = services.add_member(group, group.owner, " Alex ")
    assert alex.name == "Alex"
    with pytest.raises(ValidationError):
        services.add_member(group, group.owner, "ALEX")
    jo = services.add_member(group, group.owner, "Jo")
    with pytest.raises(ValidationError):
        services.rename_member(jo, group.owner, "alex")


def test_a_group_can_have_many_members():
    group = make_group()
    for i in range(25):
        services.add_member(group, group.owner, f"Person {i}")
    assert group.members.count() == 26


def test_rename_keeps_identity_and_records_old_and_new_names():
    group = make_group()
    alex = make_member(group, name="Alex")
    services.rename_member(alex, group.owner, "Alexander")
    alex.refresh_from_db()
    assert alex.name == "Alexander"
    activity = GroupActivity.objects.get(action="member_renamed")
    assert activity.details == {"old": "Alex", "new": "Alexander"}


def test_owners_member_cannot_be_deactivated_or_deleted():
    group = make_group()
    make_member(group)
    owner_member = group.members.get(user=group.owner)
    with pytest.raises(Conflict) as exc:
        services.set_member_active(owner_member, group.owner, False)
    assert code(exc) == "owner_member"
    with pytest.raises(Conflict) as exc:
        services.delete_member(owner_member, group.owner)
    assert code(exc) == "owner_member"


def test_last_active_member_cannot_be_deactivated():
    group = make_group(with_owner_member=False)
    only = make_member(group)
    with pytest.raises(Conflict) as exc:
        services.set_member_active(only, group.owner, False)
    assert code(exc) == "last_active_member"
    with pytest.raises(Conflict) as exc:
        services.delete_member(only, group.owner)
    assert code(exc) == "last_active_member"


def test_deactivate_and_reactivate():
    group = make_group()
    alex = make_member(group)
    services.set_member_active(alex, group.owner, False)
    alex.refresh_from_db()
    assert not alex.is_active
    services.set_member_active(alex, group.owner, True)
    alex.refresh_from_db()
    assert alex.is_active


def test_unused_member_can_be_deleted():
    group = make_group()
    alex = make_member(group)
    services.delete_member(alex, group.owner)
    assert not Member.objects.filter(pk=alex.pk).exists()
    assert GroupActivity.objects.filter(action="member_deleted").exists()


def test_member_in_use_by_a_statement_cannot_be_deleted(monkeypatch):
    """Phase 03's participant rows will point at Member with PROTECT; Django raises
    ProtectedError and the service turns it into a 409."""
    from django.db.models import ProtectedError

    group = make_group()
    alex = make_member(group)

    def refuse(self, *args, **kwargs):
        raise ProtectedError("in use", {self})

    monkeypatch.setattr(Member, "delete", refuse)
    with pytest.raises(Conflict) as exc:
        services.delete_member(alex, group.owner)
    assert code(exc) == "member_in_use"


def test_a_long_profile_name_is_shortened_to_fit_the_owner_member():
    owner = make_user(name="A" * 70)
    group = services.create_group(owner, "Flat", "UTC")
    assert group.members.get().name == "A" * 60


def test_member_writes_check_the_group_as_stored_not_a_stale_copy():
    group = make_group()
    stale = type(group).objects.get(pk=group.pk)
    services.archive_group(group, group.owner)

    with pytest.raises(Conflict) as exc:
        services.add_member(stale, group.owner, "Late")
    assert code(exc) == "group_archived"
    assert not Member.objects.filter(name="Late").exists()


def test_renaming_a_member_deleted_meanwhile_is_not_found_and_never_brings_it_back():
    from rest_framework.exceptions import NotFound

    group = make_group()
    stale = make_member(group, name="Alex")
    Member.objects.filter(pk=stale.pk).delete()

    with pytest.raises(NotFound):
        services.rename_member(stale, group.owner, "Alexis")
    assert not Member.objects.filter(pk=stale.pk).exists()


def test_deactivating_a_member_deleted_meanwhile_is_not_found():
    from rest_framework.exceptions import NotFound

    group = make_group()
    make_member(group)
    stale = make_member(group)
    Member.objects.filter(pk=stale.pk).delete()

    with pytest.raises(NotFound):
        services.set_member_active(stale, group.owner, False)


def test_a_stale_copy_of_an_already_inactive_member_records_nothing():
    group = make_group()
    member = make_member(group)
    stale = Member.objects.get(pk=member.pk)
    services.set_member_active(member, group.owner, False)

    services.set_member_active(stale, group.owner, False)

    actions = list(GroupActivity.objects.values_list("action", flat=True))
    assert actions.count("member_deactivated") == 1


def test_deleting_a_member_deleted_meanwhile_is_not_found_and_records_nothing():
    from rest_framework.exceptions import NotFound

    group = make_group()
    stale = make_member(group)
    Member.objects.filter(pk=stale.pk).delete()

    with pytest.raises(NotFound):
        services.delete_member(stale, group.owner)
    assert not GroupActivity.objects.filter(action="member_deleted").exists()
