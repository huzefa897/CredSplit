"""Who owns each transaction of a statement, in shares (docs/assignments.md). Money is never
stored here: a holder's amount is always worked out from the row's `amount_cents` and shares."""

import uuid

from django.conf import settings
from django.db import models
from django.db.models import Q
from django.db.models.functions import Lower


class Category(models.Model):
    """A spending category, owned by a person's account and used across all their groups (A3)."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="categories"
    )
    name = models.CharField(max_length=40)
    order = models.PositiveIntegerField(default=0)
    archived_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["order", "name"]
        verbose_name_plural = "categories"
        constraints = [
            models.UniqueConstraint(Lower("name"), "owner", name="unique_category_name_per_owner"),
        ]

    def __str__(self):
        return self.name


class RowAssignment(models.Model):
    """The state of one statement row. A row with no record is unassigned."""

    class Status(models.TextChoices):
        UNASSIGNED = "unassigned"
        SUGGESTED = "suggested"  # from a card default; not counted until accepted (A4, A5)
        ASSIGNED = "assigned"
        SKIPPED = "skipped"

    class Source(models.TextChoices):
        CARD_DEFAULT = "card_default"

    row = models.OneToOneField(
        "statements.StatementRow", on_delete=models.CASCADE, related_name="assignment"
    )
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.UNASSIGNED)
    category = models.ForeignKey(
        Category, null=True, blank=True, on_delete=models.PROTECT, related_name="+"
    )
    suggested_by = models.CharField(max_length=20, choices=Source.choices, blank=True, default="")
    version = models.PositiveIntegerField(default=1)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=Q(suggested_by="") | Q(status="suggested"),
                name="only_suggestions_have_a_source",
            ),
        ]

    def __str__(self):
        return f"{self.status} (row {self.row_id})"


class ShareLine(models.Model):
    """`shares` of the row held by one member. PROTECT: a member holding shares can only be
    deactivated (phase 02's member_in_use), never deleted."""

    assignment = models.ForeignKey(RowAssignment, on_delete=models.CASCADE, related_name="lines")
    member = models.ForeignKey("groups.Member", on_delete=models.PROTECT, related_name="+")
    shares = models.PositiveSmallIntegerField()

    class Meta:
        constraints = [
            models.UniqueConstraint("assignment", "member", name="unique_member_per_assignment"),
            models.CheckConstraint(
                condition=Q(shares__gte=1, shares__lte=100), name="shares_between_1_and_100"
            ),
        ]

    def __str__(self):
        return f"{self.shares} for {self.member_id}"


class AssignmentEvent(models.Model):
    """One change to a statement's assignments: a batch of rows, with each row's state before
    and after (A8, S6). The undo and redo stack is read from these, so it works across devices.
    Holds ids, shares and category ids only: never statement text."""

    class Kind(models.TextChoices):
        ASSIGN = "assign"
        SKIP = "skip"
        UNSKIP = "unskip"
        CATEGORY = "category"
        ACCEPT = "accept_suggestions"
        SUGGEST = "suggest"
        UNDO = "undo"
        REDO = "redo"
        PARTICIPANTS = "participant_change"

    class State(models.TextChoices):
        APPLIED = "applied"  # on the undo stack
        UNDONE = "undone"  # on the redo stack
        CLOSED = "closed"  # a new change ended its redo chance, or it is only a history line

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    statement = models.ForeignKey(
        "statements.Statement", on_delete=models.CASCADE, related_name="assignment_events"
    )
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    kind = models.CharField(max_length=20, choices=Kind.choices)
    state = models.CharField(max_length=7, choices=State.choices, default=State.APPLIED)
    row_ids = models.JSONField(default=list)
    # {row id: {"status", "categoryId", "suggestedBy", "shares": {member id: shares}}}
    before = models.JSONField(default=dict)
    after = models.JSONField(default=dict)
    at = models.DateTimeField(auto_now_add=True)
    undone_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["at", "id"]

    def __str__(self):
        return f"{self.kind} of {len(self.row_ids)} rows"
