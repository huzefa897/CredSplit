import pytest
from django.contrib import admin
from django.test import RequestFactory

from accounts.tests.factories import make_user
from groups.models import ExpenseGroup, GroupActivity
from groups.tests.factories import make_group

pytestmark = pytest.mark.django_db


@pytest.fixture
def staff_request():
    request = RequestFactory().get("/")
    request.user = make_user(is_staff=True, is_superuser=True)
    return request


@pytest.mark.parametrize("model", [ExpenseGroup, GroupActivity])
def test_groups_admin_is_view_only_so_every_change_goes_through_the_rules(model, staff_request):
    """Group and member changes must go through groups/services.py, which enforces the rules
    (owner's member, last active member, archived) and records the activity."""
    model_admin = admin.site._registry[model]
    group = make_group()
    obj = group if model is ExpenseGroup else None

    assert model_admin.has_view_permission(staff_request, obj)
    assert not model_admin.has_add_permission(staff_request)
    assert not model_admin.has_change_permission(staff_request, obj)
    assert not model_admin.has_delete_permission(staff_request, obj)


def test_members_are_view_only_in_the_group_admin(staff_request):
    group = make_group()
    [inline] = admin.site._registry[ExpenseGroup].get_inline_instances(staff_request, group)

    assert not inline.has_add_permission(staff_request, group)
    assert not inline.has_change_permission(staff_request, group)
    assert not inline.has_delete_permission(staff_request, group)
