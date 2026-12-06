import uuid
from zoneinfo import available_timezones

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models
from django.db.models import Q
from django.db.models.functions import Lower


def validate_time_zone(value: str) -> None:
    if value not in available_timezones():
        raise ValidationError("Enter a valid time zone, such as Australia/Sydney.")


class ExpenseGroup(models.Model):
    """The people who share one or more credit cards. Owned by one person; archived, never
    deleted. (Named ExpenseGroup so it never clashes with Django's auth Group.)"""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="expense_groups"
    )
    name = models.CharField(max_length=80)
    time_zone = models.CharField(max_length=64, validators=[validate_time_zone])
    archived_at = models.DateTimeField(null=True, blank=True)
    # The one account (last four digits) the group's statements are for; set by the first
    # verified statement, switched only on confirmation (docs/groups.md).
    account_last4 = models.CharField(max_length=4, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["name", "created_at"]
        constraints = [
            models.UniqueConstraint(
                "owner",
                Lower("name"),
                condition=Q(archived_at__isnull=True),
                name="unique_active_group_name_per_owner",
            ),
        ]

    def __str__(self):
        return self.name

    @property
    def is_archived(self) -> bool:
        return self.archived_at is not None


class Member(models.Model):
    """A named participant of one group. `user` is the optional link to a CredSplit account:
    only the owner's member has it today, and nothing else may depend on it being set."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    group = models.ForeignKey(ExpenseGroup, on_delete=models.PROTECT, related_name="members")
    name = models.CharField(max_length=60)
    is_active = models.BooleanField(default=True)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.PROTECT,
        related_name="memberships",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-is_active", "name", "created_at"]
        constraints = [
            models.UniqueConstraint(Lower("name"), "group", name="unique_member_name_per_group"),
            models.UniqueConstraint(
                "group",
                "user",
                condition=Q(user__isnull=False),
                name="unique_member_user_per_group",
            ),
        ]

    def __str__(self):
        return self.name

    @property
    def is_owner(self) -> bool:
        return self.user_id is not None and self.user_id == self.group.owner_id


class GroupActivity(models.Model):
    """Who changed what, and when. Written by groups/services.py only."""

    group = models.ForeignKey(ExpenseGroup, on_delete=models.CASCADE, related_name="activity")
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    action = models.CharField(max_length=40)
    details = models.JSONField(default=dict, blank=True)
    at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-at"]
        verbose_name_plural = "group activity"

    def __str__(self):
        return f"{self.action} ({self.group_id})"


class GroupCard(models.Model):
    """A card seen on the group's statements (its last four digits) and what it is usually for.
    The default only suggests: phase 04 asks a person to confirm each suggestion."""

    class Default(models.TextChoices):
        COMBINED = "combined"  # shared expenses
        MEMBER = "member"  # one member's own
        ASK = "ask", "Ask each time"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    group = models.ForeignKey(ExpenseGroup, on_delete=models.CASCADE, related_name="cards")
    last4 = models.CharField(max_length=4)
    label = models.CharField(max_length=40, blank=True)
    default = models.CharField(max_length=8, choices=Default.choices, default=Default.ASK)
    default_member = models.ForeignKey(
        Member, null=True, blank=True, on_delete=models.PROTECT, related_name="+"
    )
    # False until a person has answered "what is this card for" (even by skipping).
    confirmed = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["last4"]
        constraints = [
            models.UniqueConstraint("group", "last4", name="unique_card_per_group"),
        ]

    def __str__(self):
        return f"••{self.last4}"

    def clean(self):
        wants_member = self.default == self.Default.MEMBER
        if wants_member and self.default_member_id is None:
            raise ValidationError({"default_member": "Choose which member this card belongs to."})
        if not wants_member and self.default_member_id is not None:
            raise ValidationError({"default_member": "Only a member default has a member."})
        if self.default_member_id is not None and self.default_member.group_id != self.group_id:
            raise ValidationError({"default_member": "Choose a member of this group."})
