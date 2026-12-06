"""A statement in a group: its header, its rows, the corrections made to it, the participants,
and the log of every upload attempt. Money is integer cents everywhere (docs/statements.md)."""

import uuid

from django.conf import settings
from django.db import models

from .extraction.model import Kind
from .storage import private_storage


def _pdf_name(instance, filename):
    """A random name: the uploaded name is personal and never reaches the disk."""
    return f"statements/{uuid.uuid4().hex}.pdf"


class Statement(models.Model):
    class Status(models.TextChoices):
        IN_REVIEW = "in_review"
        VERIFIED = "verified"
        ASSIGNING = "assigning"  # phase 04
        FINALISED = "finalised"  # phase 05

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    group = models.ForeignKey("groups.ExpenseGroup", on_delete=models.PROTECT, related_name="+")
    # Denormalised from the group, only so "the same file twice" can be a database constraint.
    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.IN_REVIEW)

    issuer = models.CharField(max_length=40)
    account_last4 = models.CharField(max_length=4, blank=True, default="")
    period_start = models.DateField()
    period_end = models.DateField()
    opening_balance_cents = models.BigIntegerField(null=True, blank=True)
    closing_balance_cents = models.BigIntegerField(null=True, blank=True)
    declared_totals = models.JSONField(default=dict, blank=True)  # name -> int cents
    skipped_lines = models.JSONField(default=list, blank=True)  # deliberately skipped dated lines
    due_date = models.DateField(null=True, blank=True)  # reference only
    minimum_payment_cents = models.BigIntegerField(null=True, blank=True)  # reference only

    fingerprint = models.CharField(max_length=64)  # SHA-256 of the file
    pdf = models.FileField(storage=private_storage, upload_to=_pdf_name, max_length=100)
    text_lines = models.JSONField(default=list)  # the PDF's plain text, one list per page
    parser_version = models.CharField(max_length=20)
    checks = models.JSONField(default=dict)  # the last reconciliation report
    corrections_count = models.PositiveIntegerField(default=0)
    verified_at = models.DateTimeField(null=True, blank=True)

    version = models.PositiveIntegerField(default=1)  # optimistic concurrency
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+"
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-period_end", "-created_at"]
        constraints = [
            models.UniqueConstraint("owner", "fingerprint", name="unique_statement_file_per_owner"),
            models.UniqueConstraint(
                "group",
                "account_last4",
                "period_start",
                "period_end",
                condition=~models.Q(account_last4=""),
                name="unique_statement_period_per_account",
            ),
        ]

    def __str__(self):
        return f"{self.issuer} {self.period_start} to {self.period_end} ({self.status})"


class StatementRow(models.Model):
    class Origin(models.TextChoices):
        PARSED = "parsed"
        ADDED = "added"  # a person added it from an unmatched PDF line

    statement = models.ForeignKey(Statement, on_delete=models.CASCADE, related_name="rows")
    position = models.PositiveIntegerField()
    date = models.DateField()
    transaction_date = models.DateField(null=True, blank=True)
    description = models.CharField(max_length=500)
    amount_cents = models.BigIntegerField()
    balance_cents = models.BigIntegerField(null=True, blank=True)
    kind = models.CharField(max_length=12, choices=[(k.value, k.value) for k in Kind])
    kind_needs_review = models.BooleanField(default=False)
    card_last4 = models.CharField(max_length=4, blank=True, default="")
    page = models.PositiveIntegerField()
    line_index = models.PositiveIntegerField()
    source_text = models.TextField()
    origin = models.CharField(max_length=8, choices=Origin.choices, default=Origin.PARSED)

    class Meta:
        ordering = ["position"]

    def __str__(self):
        return f"row {self.position} of {self.statement_id}"


class Correction(models.Model):
    """What a person changed, with the value before and after (C4). Deleted with the statement."""

    class Action(models.TextChoices):
        EDIT = "edit"
        ADD = "add"
        REMOVE = "remove"
        TOTAL = "total"
        KIND = "kind"

    statement = models.ForeignKey(Statement, on_delete=models.CASCADE, related_name="corrections")
    row = models.ForeignKey(StatementRow, null=True, on_delete=models.SET_NULL, related_name="+")
    action = models.CharField(max_length=8, choices=Action.choices)
    field = models.CharField(max_length=40, blank=True)
    before = models.JSONField(null=True)
    after = models.JSONField(null=True)
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["at", "id"]

    def __str__(self):
        return f"{self.action} {self.field}"


class UploadAttempt(models.Model):
    """Every upload, including refused ones, and every discard (R1). Holds the file name (which
    can be personal): shown to the owner only, never logged."""

    class Result(models.TextChoices):
        VERIFIED = "verified"
        IN_REVIEW = "in_review"
        REFUSED = "refused"
        REPLACED = "replaced"
        DISCARDED = "discarded"

    group = models.ForeignKey("groups.ExpenseGroup", on_delete=models.PROTECT, related_name="+")
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    file_name = models.CharField(max_length=255, blank=True)
    size = models.PositiveBigIntegerField(default=0)
    fingerprint = models.CharField(max_length=64, blank=True)
    result = models.CharField(max_length=10, choices=Result.choices)
    reason_code = models.CharField(max_length=40, blank=True)
    checks_summary = models.JSONField(default=dict, blank=True)  # check name -> passed (no content)
    statement = models.ForeignKey(
        Statement, null=True, blank=True, on_delete=models.SET_NULL, related_name="attempts"
    )
    at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-at", "-id"]

    def __str__(self):
        return f"{self.result} ({self.reason_code})"


class StatementParticipant(models.Model):
    """A member who shares this statement. PROTECT: a member in use can only be deactivated."""

    statement = models.ForeignKey(Statement, on_delete=models.CASCADE, related_name="participants")
    member = models.ForeignKey("groups.Member", on_delete=models.PROTECT, related_name="+")

    class Meta:
        constraints = [
            models.UniqueConstraint("statement", "member", name="unique_participant_per_statement")
        ]

    def __str__(self):
        return f"{self.member_id} in {self.statement_id}"
