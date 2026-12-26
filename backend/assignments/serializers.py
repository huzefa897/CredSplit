"""The assignments API's shapes: camelCase, explicit fields, never a whole model. Amounts are
worked out here from shares by the one split function; clients never send them."""

from rest_framework import serializers

from statements.models import StatementParticipant, StatementRow

from . import services
from .models import Category
from .split import split_cents


class CategorySerializer(serializers.ModelSerializer):
    archived = serializers.SerializerMethodField()

    class Meta:
        model = Category
        fields = ("id", "name", "archived")

    def get_archived(self, category) -> bool:
        return category.archived_at is not None


def serialize_rows(statement, rows) -> list[dict]:
    """Rows with their assignment, each holder's amount and the refund hint. `rows` should come
    from a queryset with select_related("assignment") and prefetch_related("assignment__lines")."""
    order = {
        str(m): i
        for i, m in enumerate(
            StatementParticipant.objects.filter(statement=statement)
            .order_by("pk")
            .values_list("member_id", flat=True)
        )
    }
    refunds = services.refund_candidates(statement)
    return [_row(row, order, refunds) for row in rows]


def _row(row: StatementRow, order: dict[str, int], refunds: dict[int, int]) -> dict:
    assignment = getattr(row, "assignment", None)
    lines = sorted(
        assignment.lines.all() if assignment else [],
        key=lambda line: order.get(str(line.member_id), 10**6),
    )
    amounts = (
        split_cents(row.amount_cents, [(line.member_id, line.shares) for line in lines])
        if lines
        else {}
    )
    return {
        "id": row.pk,
        "position": row.position,
        "date": row.date.isoformat(),
        "transactionDate": row.transaction_date.isoformat() if row.transaction_date else None,
        "description": row.description,
        "amountCents": row.amount_cents,
        "kind": row.kind,
        "cardLast4": row.card_last4 or None,
        "status": assignment.status if assignment else "unassigned",
        "suggestedBy": (assignment.suggested_by or None) if assignment else None,
        "categoryId": str(assignment.category_id)
        if assignment and assignment.category_id
        else None,
        "shares": [
            {
                "memberId": str(line.member_id),
                "shares": line.shares,
                "amountCents": amounts[line.member_id],
            }
            for line in lines
        ],
        "version": assignment.version if assignment else 0,
        "refundCandidateId": refunds.get(row.pk),
    }


# --- what clients send ------------------------------------------------------------------------


class VersionedSerializer(serializers.Serializer):
    version = serializers.IntegerField(min_value=1)
    rowVersions = serializers.DictField(
        child=serializers.IntegerField(min_value=0), required=False, default=dict
    )


class RowsSerializer(VersionedSerializer):
    rowIds = serializers.ListField(child=serializers.IntegerField(), allow_empty=False)


class AssignSerializer(RowsSerializer):
    allocation = serializers.JSONField()
    categoryId = serializers.UUIDField(required=False, allow_null=True)


class PreviewSerializer(serializers.Serializer):
    amountCents = serializers.IntegerField()
    allocation = serializers.JSONField()


class CategoryRowsSerializer(RowsSerializer):
    categoryId = serializers.UUIDField(allow_null=True)


class AcceptSerializer(VersionedSerializer):
    rowIds = serializers.ListField(
        child=serializers.IntegerField(), required=False, allow_null=True
    )


class CategoryCreateSerializer(serializers.Serializer):
    name = serializers.CharField(trim_whitespace=False, allow_blank=True)


class CategoryUpdateSerializer(serializers.Serializer):
    name = serializers.CharField(required=False, trim_whitespace=False, allow_blank=True)
    archived = serializers.BooleanField(required=False)
