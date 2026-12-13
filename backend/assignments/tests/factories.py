"""Test data for assignments: a verified statement with participants, ready to assign."""

from groups.models import GroupCard
from groups.tests.factories import make_group, make_member
from statements import services as statement_services
from statements.models import Statement
from statements.tests.factories import make_statement


def make_assignable(members=2, **group_fields):
    """(statement, group, [member, ...]): a verified synthetic statement whose participants are
    the group's first `members` members (the owner's own first)."""
    group = make_group(**group_fields)
    people = [group.members.get(user=group.owner)]
    people += [make_member(group, name=f"Person {i}") for i in range(1, members)]
    statement = make_statement(group)
    assert statement.status == Statement.Status.VERIFIED
    statement = statement_services.set_participants(
        statement, group.owner, statement.version, [m.pk for m in people]
    )
    return statement, group, people


def make_card(group, last4, default="ask", default_member=None, confirmed=True):
    """Answer what a card is for. Verifying a statement already created its cards, so this
    updates that card (or makes it if the statement never showed it)."""
    card, _ = GroupCard.objects.update_or_create(
        group=group,
        last4=last4,
        defaults={"default": default, "default_member": default_member, "confirmed": confirmed},
    )
    return card
