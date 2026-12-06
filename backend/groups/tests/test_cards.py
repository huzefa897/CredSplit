"""The group's account and its cards (S2, K1 to K5), and the cards API."""

import pytest
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import IntegrityError, transaction
from rest_framework.exceptions import NotFound, ValidationError

from accounts.tests.factories import make_user
from groups import services
from groups.models import GroupActivity
from groups.tests.factories import make_card, make_group, make_member

pytestmark = pytest.mark.django_db

URL = "/api/v1/groups/"


def cards_url(group, card=None):
    return f"{URL}{group.id}/cards/" + (f"{card.id}/" if card else "")


def activity(group):
    return list(group.activity.order_by("id").values_list("action", flat=True))


# --- the model (K1) ---


def test_a_new_card_asks_each_time_by_default():
    card = make_card(make_group(), "9001")
    assert (card.default, card.default_member, card.label, card.confirmed) == (
        "ask",
        None,
        "",
        False,
    )


def test_a_card_default_of_member_needs_a_member_and_only_then():
    group = make_group()
    member = make_member(group)
    with pytest.raises(DjangoValidationError):
        make_card(group, "9001", default="member").full_clean()
    with pytest.raises(DjangoValidationError):
        make_card(group, "9002", default="combined", default_member=member).full_clean()
    make_card(group, "9003", default="member", default_member=member).full_clean()


def test_a_card_exists_once_per_group_and_the_member_must_be_in_that_group():
    group = make_group()
    make_card(group, "9001")
    with pytest.raises(IntegrityError), transaction.atomic():
        make_card(group, "9001")
    other = make_member(make_group())
    with pytest.raises(DjangoValidationError):
        make_card(group, "9002", default="member", default_member=other).full_clean()


# --- recording a verified statement ---


def test_the_first_verified_statement_sets_the_groups_account():
    group = make_group()
    services.record_verified_statement(group, group.owner, account_last4="9000", card_last4s=[])
    group.refresh_from_db()
    assert group.account_last4 == "9000"
    assert activity(group) == ["account_set"]


def test_a_different_account_switches_and_records_the_old_and_new():
    group = make_group(account_last4="9000")
    services.record_verified_statement(group, group.owner, account_last4="1234", card_last4s=[])
    group.refresh_from_db()
    assert group.account_last4 == "1234"
    event = group.activity.get()
    assert (event.action, event.details) == ("account_changed", {"old": "9000", "new": "1234"})


def test_the_same_account_again_records_nothing():
    group = make_group(account_last4="9000")
    services.record_verified_statement(group, group.owner, account_last4="9000", card_last4s=[])
    assert activity(group) == []


def test_new_cards_are_created_once_asking_each_time():
    group = make_group()
    services.record_verified_statement(
        group, group.owner, account_last4="9000", card_last4s=["9001", "9002", "9001", "9000"]
    )
    assert sorted(group.cards.values_list("last4", flat=True)) == ["9001", "9002"]
    assert set(group.cards.values_list("default", flat=True)) == {"ask"}
    services.record_verified_statement(
        group, group.owner, account_last4="9000", card_last4s=["9001", "9003"]
    )
    assert group.cards.count() == 3  # the account's own digits are never a card


def test_an_existing_cards_settings_are_kept():
    group = make_group()
    make_card(group, "9001", default="combined", label="Joint", confirmed=True)
    services.record_verified_statement(
        group, group.owner, account_last4="9000", card_last4s=["9001"]
    )
    card = group.cards.get()
    assert (card.default, card.label, card.confirmed) == ("combined", "Joint", True)


# --- editing a card (K1, K2, K5) ---


def test_setting_a_default_confirms_the_card_and_records_it():
    group = make_group()
    member = make_member(group)
    card = make_card(group, "9001")
    done = services.update_card(
        card, group.owner, label="  Alex's   card ", default="member", default_member=member
    )
    assert (done.label, done.default, done.default_member, done.confirmed) == (
        "Alex's card",
        "member",
        member,
        True,
    )
    assert activity(group) == ["card_updated"]


def test_choosing_combined_or_ask_clears_the_member():
    group = make_group()
    member = make_member(group)
    card = make_card(group, "9001", default="member", default_member=member)
    done = services.update_card(card, group.owner, default="combined")
    assert done.default_member is None


def test_skipping_means_ask_each_time_and_still_confirms_the_card():
    group = make_group()
    card = make_card(group, "9001")
    done = services.update_card(card, group.owner, default="ask")
    assert (done.default, done.confirmed) == ("ask", True)


def test_a_member_default_needs_a_member_of_this_group():
    group = make_group()
    card = make_card(group, "9001")
    stranger = make_member(make_group())
    for member in (None, stranger):
        with pytest.raises(ValidationError):
            services.update_card(card, group.owner, default="member", default_member=member)
    card.refresh_from_db()
    assert (card.default, card.confirmed) == ("ask", False)


def test_a_label_can_be_at_most_40_characters():
    group = make_group()
    with pytest.raises(ValidationError):
        services.update_card(make_card(group, "9001"), group.owner, label="x" * 41)


def test_an_archived_group_cannot_change_its_cards():
    group = make_group()
    card = make_card(group, "9001")
    services.archive_group(group, group.owner)
    with pytest.raises(services.Conflict):
        services.update_card(card, group.owner, default="combined")


def test_another_persons_card_is_not_found():
    card = make_card(make_group(), "9001")
    with pytest.raises(NotFound):
        services.update_card(card, make_user(), default="combined")


# --- deleting a member resets the card defaults pointing at them ---


def test_deleting_a_member_resets_their_cards_to_ask_and_records_it():
    group = make_group()
    member = make_member(group)
    card = make_card(group, "9001", default="member", default_member=member)
    other = make_card(group, "9002", default="combined")
    services.delete_member(member, group.owner)
    card.refresh_from_db()
    other.refresh_from_db()
    assert (card.default, card.default_member) == ("ask", None)
    assert other.default == "combined"
    assert activity(group) == ["card_default_reset", "member_deleted"]


def test_a_refused_delete_leaves_the_card_defaults_alone():
    group = make_group()
    owner_member = group.members.get(user=group.owner)
    card = make_card(group, "9001", default="member", default_member=owner_member)
    with pytest.raises(services.Conflict):
        services.delete_member(owner_member, group.owner)
    card.refresh_from_db()
    assert card.default == "member"
    assert GroupActivity.objects.count() == 0


# --- the API ---


def test_cards_are_listed_for_the_owner_only(signed_in_client, user):
    group = make_group(user)
    make_card(group, "9001", label="Joint")
    make_card(make_group(make_user()), "9002")
    body = signed_in_client.get(cards_url(group)).json()
    [card] = body["results"]
    assert card == {
        "id": card["id"],
        "last4": "9001",
        "label": "Joint",
        "default": "ask",
        "defaultMemberId": None,
        "confirmed": False,
    }
    stranger = make_group(make_user())
    assert signed_in_client.get(cards_url(stranger)).status_code == 404


def test_a_card_is_edited_through_the_api(signed_in_client, user):
    group = make_group(user)
    member = make_member(group)
    card = make_card(group, "9001")
    response = signed_in_client.patch(
        cards_url(group, card),
        {"label": "Alex", "default": "member", "defaultMemberId": str(member.id)},
        format="json",
    )
    assert response.status_code == 200
    assert response.json()["defaultMemberId"] == str(member.id)
    assert response.json()["confirmed"] is True


@pytest.mark.parametrize(
    "body",
    [
        {"default": "everyone"},
        {"default": "member"},
        {"default": "member", "defaultMemberId": "not-a-uuid"},
        {"label": "x" * 41},
    ],
)
def test_invalid_card_edits_are_400(signed_in_client, user, body):
    group = make_group(user)
    card = make_card(group, "9001")
    assert signed_in_client.patch(cards_url(group, card), body, format="json").status_code == 400


def test_another_persons_card_is_404_and_cards_are_not_created_or_deleted_by_the_client(
    signed_in_client, user
):
    group = make_group(user)
    theirs = make_card(make_group(make_user()), "9002")
    assert signed_in_client.patch(cards_url(group, theirs), {}, format="json").status_code == 404
    assert signed_in_client.post(cards_url(group), {"last4": "1"}, format="json").status_code == 405
    card = make_card(group, "9001")
    assert signed_in_client.delete(cards_url(group, card)).status_code == 405


def test_the_group_shows_its_account(signed_in_client, user):
    group = make_group(user, account_last4="9000")
    assert signed_in_client.get(f"{URL}{group.id}/").json()["accountLast4"] == "9000"
    empty = make_group(user)
    assert signed_in_client.get(f"{URL}{empty.id}/").json()["accountLast4"] is None
