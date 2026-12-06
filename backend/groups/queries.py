from .models import ExpenseGroup


def groups_for_user(user):
    """The only access rule: the groups a person may see and change. Every view uses it, so
    other people's groups are 404s and never in lists."""
    return ExpenseGroup.objects.filter(owner=user)
