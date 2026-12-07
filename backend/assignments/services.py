"""Assignment logic (docs/assignments.md). Every service is one transaction, scoped through
`groups_for_user` (another person's statement is a 404), and never logs statement text."""

from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import NotFound, ValidationError

from statements.errors import conflict

from .models import Category, RowAssignment

STARTER_CATEGORIES = (
    "Groceries",
    "Dining",
    "Transport",
    "Utilities",
    "Shopping",
    "Entertainment",
    "Travel",
    "Health",
    "Fees & interest",
    "Other",
)

MAX_CATEGORY_NAME = 40


# --- categories -------------------------------------------------------------------------------


def _clean_name(owner, name, *, exclude=None) -> str:
    name = " ".join(str(name or "").split())
    if not name or len(name) > MAX_CATEGORY_NAME:
        raise ValidationError({"name": [f"Enter a name of 1 to {MAX_CATEGORY_NAME} characters."]})
    taken = Category.objects.filter(owner=owner, name__iexact=name)
    if exclude is not None:
        taken = taken.exclude(pk=exclude.pk)
    if taken.exists():
        raise ValidationError({"name": ["You already have a category with this name."]})
    return name


def list_categories(owner, *, include_archived: bool = False) -> list[Category]:
    """The person's categories, seeding the starter list when they have none yet (archived ones
    count, so only someone who deleted every single one would be given the list again)."""
    if not Category.objects.filter(owner=owner).exists():
        _seed(owner)
    categories = Category.objects.filter(owner=owner)
    if not include_archived:
        categories = categories.filter(archived_at__isnull=True)
    return list(categories)


def _seed(owner) -> None:
    with transaction.atomic():
        Category.objects.bulk_create(
            Category(owner=owner, name=name, order=i) for i, name in enumerate(STARTER_CATEGORIES)
        )


def create_category(owner, name) -> Category:
    name = _clean_name(owner, name)
    last = Category.objects.filter(owner=owner).order_by("-order").first()
    return Category.objects.create(owner=owner, name=name, order=(last.order + 1) if last else 0)


def update_category(category, actor, *, name=None, archived=None) -> Category:
    with transaction.atomic():
        try:
            category = Category.objects.select_for_update().get(pk=category.pk, owner=actor)
        except Category.DoesNotExist:
            raise NotFound() from None
        if name is not None:
            category.name = _clean_name(actor, name, exclude=category)
        if archived is not None:
            category.archived_at = timezone.now() if archived else None
        category.save()
        return category


def delete_category(category, actor) -> None:
    """Only a category nothing uses can be deleted; the rest are archived (A3)."""
    with transaction.atomic():
        try:
            category = Category.objects.select_for_update().get(pk=category.pk, owner=actor)
        except Category.DoesNotExist:
            raise NotFound() from None
        if RowAssignment.objects.filter(category=category).exists():
            raise conflict("category_in_use", "Archive this category instead: it is in use.")
        category.delete()
