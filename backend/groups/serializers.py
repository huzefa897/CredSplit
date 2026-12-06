from rest_framework import serializers

from . import services
from .models import ExpenseGroup, GroupCard, Member, validate_time_zone


class MemberSerializer(serializers.ModelSerializer):
    isActive = serializers.BooleanField(source="is_active", required=False)
    isOwner = serializers.BooleanField(source="is_owner", read_only=True)
    createdAt = serializers.DateTimeField(source="created_at", read_only=True)
    name = serializers.CharField(max_length=60, trim_whitespace=True)

    class Meta:
        model = Member
        fields = ("id", "name", "isActive", "isOwner", "createdAt")
        read_only_fields = ("id",)


class GroupSerializer(serializers.ModelSerializer):
    name = serializers.CharField(max_length=80, trim_whitespace=True)
    timeZone = serializers.CharField(
        source="time_zone", max_length=64, validators=[validate_time_zone]
    )
    isArchived = serializers.BooleanField(source="is_archived", read_only=True)
    archivedAt = serializers.DateTimeField(source="archived_at", read_only=True)
    activeMemberCount = serializers.SerializerMethodField()
    accountLast4 = serializers.SerializerMethodField()
    createdAt = serializers.DateTimeField(source="created_at", read_only=True)

    class Meta:
        model = ExpenseGroup
        fields = (
            "id",
            "name",
            "timeZone",
            "isArchived",
            "archivedAt",
            "activeMemberCount",
            "accountLast4",
            "createdAt",
        )
        read_only_fields = ("id",)

    def get_accountLast4(self, group) -> str | None:
        return group.account_last4 or None

    def get_activeMemberCount(self, group) -> int:
        return sum(1 for m in group.members.all() if m.is_active)

    def validate_name(self, value):
        value = services.clean_name(value)
        if not value:
            raise serializers.ValidationError("This field may not be blank.")
        return value


class GroupDetailSerializer(GroupSerializer):
    members = MemberSerializer(many=True, read_only=True)

    class Meta(GroupSerializer.Meta):
        fields = (*GroupSerializer.Meta.fields, "members")


class GroupCardSerializer(serializers.ModelSerializer):
    """What a card is for. `default` is only a suggestion (phase 04 asks a person to confirm)."""

    defaultMemberId = serializers.UUIDField(
        source="default_member_id", required=False, allow_null=True
    )
    label = serializers.CharField(max_length=40, required=False, allow_blank=True)
    default = serializers.ChoiceField(choices=GroupCard.Default.choices, required=False)

    class Meta:
        model = GroupCard
        fields = ("id", "last4", "label", "default", "defaultMemberId", "confirmed")
        read_only_fields = ("id", "last4", "confirmed")
