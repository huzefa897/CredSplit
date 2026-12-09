"""The statements API's shapes: camelCase, explicit fields, never a whole model."""

from rest_framework import serializers

from .extraction.model import Kind
from .models import Correction, Statement, StatementRow, UploadAttempt


def camel_check(check: dict) -> dict:
    return {
        "name": check["name"],
        "passed": check["passed"],
        "detail": check["detail"],
        "rowIds": check.get("row_ids", []),
        "unmatchedLines": [
            {"page": u["page"], "lineIndex": u["line_index"], "text": u["text"]}
            for u in check.get("unmatched_lines", [])
        ],
    }


class StatementSerializer(serializers.ModelSerializer):
    """A statement in a list."""

    groupId = serializers.UUIDField(source="group_id", read_only=True)
    accountLast4 = serializers.SerializerMethodField()
    periodStart = serializers.DateField(source="period_start")
    periodEnd = serializers.DateField(source="period_end")
    openingBalanceCents = serializers.IntegerField(source="opening_balance_cents")
    closingBalanceCents = serializers.IntegerField(source="closing_balance_cents")
    rowCount = serializers.SerializerMethodField()
    assignmentComplete = serializers.SerializerMethodField()
    correctionsCount = serializers.IntegerField(source="corrections_count")
    verifiedAt = serializers.DateTimeField(source="verified_at")
    createdAt = serializers.DateTimeField(source="created_at")

    class Meta:
        model = Statement
        fields = (
            "id",
            "groupId",
            "status",
            "issuer",
            "accountLast4",
            "periodStart",
            "periodEnd",
            "openingBalanceCents",
            "closingBalanceCents",
            "rowCount",
            "assignmentComplete",
            "correctionsCount",
            "verifiedAt",
            "createdAt",
        )

    def get_accountLast4(self, statement) -> str | None:
        return statement.account_last4 or None

    def get_rowCount(self, statement) -> int:
        annotated = getattr(statement, "row_count", None)
        return annotated if annotated is not None else statement.rows.count()

    def get_assignmentComplete(self, statement) -> bool:
        """Every row is assigned (the assignments summary's rule): the create journey is over."""
        splittable = statement.rows.exclude(kind="payment")
        assigned = getattr(statement, "assigned_count", None)
        total = getattr(statement, "split_count", None)
        if assigned is None or total is None:
            assigned = splittable.filter(assignment__status="assigned").count()
            total = splittable.count()
        return total > 0 and assigned == total


class CorrectionSerializer(serializers.ModelSerializer):
    rowId = serializers.IntegerField(source="row_id", read_only=True)
    actorName = serializers.CharField(source="actor.name", read_only=True)

    class Meta:
        model = Correction
        fields = ("id", "rowId", "action", "field", "before", "after", "actorName", "at")


class StatementDetailSerializer(StatementSerializer):
    """Everything the review and summary screens need, with the checks and their rows named."""

    declaredTotals = serializers.JSONField(source="declared_totals")
    parserVersion = serializers.CharField(source="parser_version")
    checks = serializers.SerializerMethodField()
    unmatchedLines = serializers.SerializerMethodField()
    kindReviewRowIds = serializers.SerializerMethodField()
    participantIds = serializers.SerializerMethodField()
    corrections = CorrectionSerializer(many=True, read_only=True)
    warnings = serializers.SerializerMethodField()

    class Meta(StatementSerializer.Meta):
        fields = (
            *StatementSerializer.Meta.fields,
            "declaredTotals",
            "version",
            "parserVersion",
            "checks",
            "unmatchedLines",
            "kindReviewRowIds",
            "participantIds",
            "corrections",
            "warnings",
        )

    def _checks(self, statement) -> list[dict]:
        return [camel_check(c) for c in statement.checks.get("checks", [])]

    def get_checks(self, statement) -> list[dict]:
        return self._checks(statement)

    def get_unmatchedLines(self, statement) -> list[dict]:
        coverage = next((c for c in self._checks(statement) if c["name"] == "coverage"), None)
        return coverage["unmatchedLines"] if coverage else []

    def get_kindReviewRowIds(self, statement) -> list[int]:
        return list(statement.rows.filter(kind_needs_review=True).values_list("id", flat=True))

    def get_participantIds(self, statement) -> list[str]:
        # In the order shares are split in (the order they were added: oldest member first).
        return [str(p.member_id) for p in sorted(statement.participants.all(), key=lambda p: p.pk)]

    def get_warnings(self, statement) -> list[dict]:
        """A period that overlaps another statement's without matching it (D3): a warning."""
        others = (
            Statement.objects.filter(
                group_id=statement.group_id,
                period_start__lte=statement.period_end,
                period_end__gte=statement.period_start,
            )
            .exclude(pk=statement.pk)
            .exclude(
                account_last4=statement.account_last4,
                period_start=statement.period_start,
                period_end=statement.period_end,
            )
        )
        return [
            {
                "code": "overlapping_period",
                "statementId": str(o.pk),
                "periodStart": o.period_start.isoformat(),
                "periodEnd": o.period_end.isoformat(),
            }
            for o in others
        ]


class StatementRowSerializer(serializers.ModelSerializer):
    transactionDate = serializers.DateField(source="transaction_date")
    amountCents = serializers.IntegerField(source="amount_cents")
    balanceCents = serializers.IntegerField(source="balance_cents")
    kindNeedsReview = serializers.BooleanField(source="kind_needs_review")
    cardLast4 = serializers.SerializerMethodField()
    lineIndex = serializers.IntegerField(source="line_index")
    sourceText = serializers.CharField(source="source_text")

    class Meta:
        model = StatementRow
        fields = (
            "id",
            "position",
            "date",
            "transactionDate",
            "description",
            "amountCents",
            "balanceCents",
            "kind",
            "kindNeedsReview",
            "cardLast4",
            "page",
            "lineIndex",
            "sourceText",
            "origin",
        )

    def get_cardLast4(self, row) -> str | None:
        return row.card_last4 or None


class UploadAttemptSerializer(serializers.ModelSerializer):
    fileName = serializers.CharField(source="file_name")
    reasonCode = serializers.CharField(source="reason_code")
    checksSummary = serializers.JSONField(source="checks_summary")
    statementId = serializers.UUIDField(source="statement_id", allow_null=True)

    class Meta:
        model = UploadAttempt
        fields = (
            "id",
            "fileName",
            "size",
            "result",
            "reasonCode",
            "checksSummary",
            "statementId",
            "at",
        )


# --- what clients send ------------------------------------------------------------------------


class UploadSerializer(serializers.Serializer):
    file = serializers.FileField(allow_empty_file=True)
    replaces = serializers.UUIDField(required=False, allow_null=True)
    confirmAccount = serializers.BooleanField(required=False, default=False)


class VersionedSerializer(serializers.Serializer):
    version = serializers.IntegerField(min_value=1)


class RowEditSerializer(VersionedSerializer):
    date = serializers.DateField(required=False)
    description = serializers.CharField(required=False, allow_blank=True, trim_whitespace=False)
    amountCents = serializers.IntegerField(required=False)
    balanceCents = serializers.IntegerField(required=False, allow_null=True)
    kind = serializers.ChoiceField(choices=[k.value for k in Kind], required=False)

    def changes(self) -> dict:
        names = {
            "date": "date",
            "description": "description",
            "amountCents": "amount_cents",
            "balanceCents": "balance_cents",
            "kind": "kind",
        }
        return {names[k]: v for k, v in self.validated_data.items() if k in names}


class RowAddSerializer(VersionedSerializer):
    page = serializers.IntegerField(min_value=1)
    lineIndex = serializers.IntegerField(min_value=0)
    date = serializers.DateField()
    description = serializers.CharField(allow_blank=True, trim_whitespace=False)
    amountCents = serializers.IntegerField()
    balanceCents = serializers.IntegerField(allow_null=True)
    kind = serializers.ChoiceField(choices=[k.value for k in Kind])
    transactionDate = serializers.DateField(required=False, allow_null=True)
    cardLast4 = serializers.RegexField(r"^\d{4}$", required=False, allow_null=True)


class DeclaredTotalsSerializer(VersionedSerializer):
    declaredTotals = serializers.DictField(child=serializers.IntegerField(min_value=0))


class ConfirmKindsSerializer(VersionedSerializer):
    rowIds = serializers.ListField(child=serializers.IntegerField(), allow_empty=False)


class ParticipantsSerializer(VersionedSerializer):
    memberIds = serializers.ListField(child=serializers.UUIDField())
    # What to do with shares held by a member being removed (assignments.services).
    resolution = serializers.JSONField(required=False, allow_null=True)
