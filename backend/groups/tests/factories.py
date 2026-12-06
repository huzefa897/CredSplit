from itertools import count

from accounts.tests.factories import make_user
from groups.models import ExpenseGroup, GroupCard, Member

_serial = count(1)


def make_group(owner=None, with_owner_member=True, **fields):
    """A group with its owner as the first member (as groups.services.create_group does)."""
    owner = owner or make_user()
    fields.setdefault("name", f"Group {next(_serial)}")
    fields.setdefault("time_zone", "Australia/Sydney")
    group = ExpenseGroup.objects.create(owner=owner, **fields)
    if with_owner_member:
        Member.objects.create(group=group, name=owner.name or "Me", user=owner)
    return group


def make_member(group=None, **fields):
    fields.setdefault("name", f"Member {next(_serial)}")
    return Member.objects.create(group=group or make_group(), **fields)


def make_card(group=None, last4="9001", **fields):
    return GroupCard.objects.create(group=group or make_group(), last4=last4, **fields)
