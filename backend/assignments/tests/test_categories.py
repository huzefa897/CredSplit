"""Categories belong to the owner's account (A3): a starter list, unique names, archive."""

import pytest
from django.db import IntegrityError, transaction
from rest_framework.exceptions import ValidationError

from accounts.tests.factories import make_user
from assignments import services
from assignments.models import Category
from assignments.services import STARTER_CATEGORIES

pytestmark = pytest.mark.django_db


def test_the_starter_list_is_seeded_once_per_person():
    user = make_user()
    first = services.list_categories(user)
    assert [c.name for c in first] == list(STARTER_CATEGORIES)
    assert len(services.list_categories(user)) == len(STARTER_CATEGORIES)
    assert Category.objects.filter(owner=user).count() == len(STARTER_CATEGORIES)


def test_each_person_has_their_own_categories():
    a, b = make_user(), make_user()
    services.list_categories(a)
    services.create_category(a, "Pets")
    assert "Pets" not in [c.name for c in services.list_categories(b)]


def test_names_are_unique_per_person_ignoring_case():
    user = make_user()
    services.create_category(user, "Pets")
    with pytest.raises(ValidationError):
        services.create_category(user, " pets ")
    services.create_category(make_user(), "Pets")  # another person may


def test_the_database_enforces_the_unique_name():
    user = make_user()
    Category.objects.create(owner=user, name="Pets")
    with pytest.raises(IntegrityError), transaction.atomic():
        Category.objects.create(owner=user, name="PETS")


@pytest.mark.parametrize("name", ["", "   ", "x" * 41])
def test_bad_names_are_refused(name):
    with pytest.raises(ValidationError):
        services.create_category(make_user(), name)


def test_rename_archive_and_restore():
    user = make_user()
    category = services.create_category(user, "Pets")
    services.update_category(category, user, name="Animals")
    category.refresh_from_db()
    assert category.name == "Animals"
    services.update_category(category, user, archived=True)
    category.refresh_from_db()
    assert category.archived_at is not None
    assert category not in services.list_categories(user)
    assert category in services.list_categories(user, include_archived=True)
    services.update_category(category, user, archived=False)
    category.refresh_from_db()
    assert category.archived_at is None
