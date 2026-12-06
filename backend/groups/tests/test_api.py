import pytest

from accounts.tests.factories import make_user
from groups.tests.factories import make_group, make_member

pytestmark = pytest.mark.django_db

URL = "/api/v1/groups/"


def detail_url(group, suffix=""):
    return f"{URL}{group.id}/{suffix}"


def member_url(group, member):
    return f"{URL}{group.id}/members/{member.id}/"


def test_signed_out_is_401(api_client):
    assert api_client.get(URL).status_code == 401


def test_create_returns_detail_with_the_owner_member(signed_in_client, user):
    response = signed_in_client.post(
        URL, {"name": "Flat 12", "timeZone": "Australia/Sydney"}, format="json"
    )

    assert response.status_code == 201
    body = response.json()
    assert body["name"] == "Flat 12"
    assert body["timeZone"] == "Australia/Sydney"
    assert body["isArchived"] is False
    assert body["activeMemberCount"] == 1
    [member] = body["members"]
    assert member["isOwner"] is True and member["isActive"] is True
    assert "user" not in member


def test_create_validates_fields_and_duplicate_names(signed_in_client):
    bad = signed_in_client.post(URL, {"name": " ", "timeZone": "Nope"}, format="json")
    assert bad.status_code == 400
    assert {"name", "timeZone"} <= set(bad.json())

    signed_in_client.post(URL, {"name": "Flat", "timeZone": "UTC"}, format="json")
    dup = signed_in_client.post(URL, {"name": "flat", "timeZone": "UTC"}, format="json")
    assert dup.status_code == 400 and "name" in dup.json()


def test_list_shows_only_my_groups_and_filters_archived(signed_in_client, user):
    mine = make_group(user, name="Mine")
    archived = make_group(user, name="Old")
    signed_in_client.post(detail_url(archived, "archive/"))
    make_group(make_user(), name="Theirs")

    active = signed_in_client.get(URL).json()
    assert [g["id"] for g in active["results"]] == [str(mine.id)]
    assert active["results"][0]["activeMemberCount"] == 1

    old = signed_in_client.get(URL, {"archived": "true"}).json()
    assert [g["id"] for g in old["results"]] == [str(archived.id)]


def test_someone_elses_group_and_members_are_404(signed_in_client):
    theirs = make_group(make_user())
    other_member = make_member(theirs)

    assert signed_in_client.get(detail_url(theirs)).status_code == 404
    assert (
        signed_in_client.patch(detail_url(theirs), {"name": "x"}, format="json").status_code == 404
    )
    assert signed_in_client.post(detail_url(theirs, "archive/")).status_code == 404
    assert signed_in_client.post(detail_url(theirs, "members/"), {"name": "x"}).status_code == 404
    assert (
        signed_in_client.patch(member_url(theirs, other_member), {"name": "x"}).status_code == 404
    )
    assert signed_in_client.delete(member_url(theirs, other_member)).status_code == 404


def test_a_member_of_another_group_is_404_under_my_group(signed_in_client, user):
    mine = make_group(user)
    stray = make_member(make_group(user))
    assert signed_in_client.delete(member_url(mine, stray)).status_code == 404


def test_rename_group_and_change_time_zone(signed_in_client, user):
    group = make_group(user, name="Flat")
    response = signed_in_client.patch(
        detail_url(group), {"name": "Flat 12", "timeZone": "Europe/London"}, format="json"
    )
    assert response.status_code == 200
    assert (response.json()["name"], response.json()["timeZone"]) == ("Flat 12", "Europe/London")


def test_groups_cannot_be_deleted(signed_in_client, user):
    assert signed_in_client.delete(detail_url(make_group(user))).status_code == 405


def test_archive_then_changes_are_409_and_restore_works(signed_in_client, user):
    group = make_group(user)
    archived = signed_in_client.post(detail_url(group, "archive/"))
    assert archived.status_code == 200 and archived.json()["isArchived"] is True

    refused = signed_in_client.post(detail_url(group, "members/"), {"name": "Alex"}, format="json")
    assert refused.status_code == 409 and refused.json()["code"] == "group_archived"
    renamed = signed_in_client.patch(detail_url(group), {"name": "x"}, format="json")
    assert renamed.status_code == 409 and renamed.json()["code"] == "group_archived"

    restored = signed_in_client.post(detail_url(group, "restore/"))
    assert restored.status_code == 200 and restored.json()["isArchived"] is False


def test_restore_with_a_taken_name_is_409(signed_in_client, user):
    old = make_group(user, name="Flat")
    signed_in_client.post(detail_url(old, "archive/"))
    make_group(user, name="Flat")
    response = signed_in_client.post(detail_url(old, "restore/"))
    assert response.status_code == 409 and response.json()["code"] == "name_taken"


def test_add_rename_deactivate_and_delete_a_member(signed_in_client, user):
    group = make_group(user)
    created = signed_in_client.post(detail_url(group, "members/"), {"name": "Alex"}, format="json")
    assert created.status_code == 201
    assert created.json()["isOwner"] is False
    url = f"{detail_url(group, 'members/')}{created.json()['id']}/"

    renamed = signed_in_client.patch(url, {"name": "Alexander"}, format="json")
    assert renamed.json()["name"] == "Alexander"

    off = signed_in_client.patch(url, {"isActive": False}, format="json")
    assert off.json()["isActive"] is False
    detail = signed_in_client.get(detail_url(group)).json()
    assert detail["activeMemberCount"] == 1
    assert [m["name"] for m in detail["members"]] == [user.name or "Me", "Alexander"]

    assert signed_in_client.delete(url).status_code == 204


def test_duplicate_member_name_is_400_on_name(signed_in_client, user):
    group = make_group(user)
    signed_in_client.post(detail_url(group, "members/"), {"name": "Alex"}, format="json")
    dup = signed_in_client.post(detail_url(group, "members/"), {"name": "alex"}, format="json")
    assert dup.status_code == 400 and "name" in dup.json()


def test_owner_member_rules_surface_as_409(signed_in_client, user):
    group = make_group(user)
    owner_member = group.members.get(user=user)
    off = signed_in_client.patch(
        member_url(group, owner_member), {"isActive": False}, format="json"
    )
    assert off.status_code == 409 and off.json()["code"] == "owner_member"
    gone = signed_in_client.delete(member_url(group, owner_member))
    assert gone.status_code == 409 and gone.json()["code"] == "owner_member"


def test_is_active_and_ids_in_the_body_are_never_trusted(signed_in_client, user):
    group = make_group(user)
    other = make_group(make_user())
    response = signed_in_client.post(
        detail_url(group, "members/"),
        {"name": "Alex", "group": str(other.id), "user": user.id, "isOwner": True},
        format="json",
    )
    assert response.status_code == 201
    assert response.json()["isOwner"] is False
    assert other.members.count() == 1


def test_a_member_id_that_is_not_a_uuid_is_404(signed_in_client, user):
    group = make_group(owner=user)
    url = f"{URL}{group.id}/members/abc/"
    assert signed_in_client.patch(url, {"name": "X"}, format="json").status_code == 404
    assert signed_in_client.delete(url).status_code == 404


def test_a_refused_member_patch_changes_nothing(signed_in_client, user):
    group = make_group(owner=user)
    owner_member = group.members.get()
    response = signed_in_client.patch(
        member_url(group, owner_member), {"name": "Renamed", "isActive": False}, format="json"
    )

    assert response.status_code == 409
    owner_member.refresh_from_db()
    assert owner_member.name != "Renamed"
