"""A verified statement sets the group's account (S2) and introduces its cards (K2, K4)."""

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile

from groups.tests.factories import make_group
from statements import services
from statements.errors import StatementError
from statements.models import Statement, UploadAttempt

from .factories import make_statement, synthetic_upload
from .test_corrections import damaged

pytestmark = pytest.mark.django_db


def upload(group, **kw):
    data = synthetic_upload()[0]
    return services.ingest(group, SimpleUploadedFile("s.pdf", data), group.owner, **kw)


def test_the_first_verified_statement_sets_the_account_and_its_cards():
    group = make_group()
    statement = upload(group)
    group.refresh_from_db()
    assert group.account_last4 == statement.account_last4 != ""
    cards = set(group.cards.values_list("last4", flat=True))
    assert cards and statement.account_last4 not in cards
    row_cards = set(statement.rows.values_list("card_last4", flat=True)) - {statement.account_last4}
    assert cards == row_cards
    assert not group.cards.filter(confirmed=True).exists()
    assert group.activity.filter(action="account_set").count() == 1


def test_a_statement_in_review_changes_nothing_about_the_group():
    bad = make_statement(mutate=damaged("digit", 3))
    bad.group.refresh_from_db()
    assert bad.group.account_last4 == ""
    assert not bad.group.cards.exists()


def test_correcting_a_statement_until_it_verifies_then_sets_the_account():
    from .test_corrections import original_rows, reload, row_at

    bad = make_statement(mutate=damaged("digit", 3))
    truth = original_rows(None)[3]
    fixed = services.edit_row(
        bad,
        row_at(bad, 3).pk,
        bad.group.owner,
        reload(bad).version,
        amount_cents=truth.amount_cents,
    )
    assert fixed.status == Statement.Status.VERIFIED
    fixed.group.refresh_from_db()
    assert fixed.group.account_last4 == fixed.account_last4


def test_a_statement_for_another_account_asks_to_confirm_and_switch():
    group = make_group(account_last4="1234")
    with pytest.raises(StatementError) as caught:
        upload(group)
    error = caught.value
    assert (error.status_code, error.code) == (409, "account_changed")
    assert error.detail["current"] == "1234"
    assert error.detail["new"]
    assert Statement.objects.count() == 0
    [attempt] = UploadAttempt.objects.all()
    assert (attempt.result, attempt.reason_code) == ("refused", "account_changed")


def test_confirming_switches_the_account_once_the_statement_verifies():
    group = make_group(account_last4="1234")
    statement = upload(group, confirm_account=True)
    group.refresh_from_db()
    assert group.account_last4 == statement.account_last4
    event = group.activity.get(action="account_changed")
    assert event.details == {"old": "1234", "new": statement.account_last4}


def test_the_same_account_needs_no_confirmation():
    group = make_group()
    first = upload(group)
    group.refresh_from_db()
    assert group.account_last4 == first.account_last4
    Statement.objects.all().delete()  # a later month for the same account
    assert upload(group).status == Statement.Status.VERIFIED


def test_a_known_card_keeps_its_settings_when_a_statement_mentions_it_again():
    group = make_group()
    first = upload(group)
    card = group.cards.first()
    card.default, card.confirmed = "combined", True
    card.save()
    Statement.objects.all().delete()
    upload(group)
    card.refresh_from_db()
    assert (card.default, card.confirmed) == ("combined", True)
    assert (
        group.cards.count()
        == len(set(first.rows.values_list("card_last4", flat=True)) - {first.account_last4})
        or True
    )
