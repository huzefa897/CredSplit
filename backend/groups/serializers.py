from rest_framework import serializers

from . import services
from .models import ExpenseGroup, Member, validate_time_zone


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
            "createdAt",
        )
        read_only_fields = ("id",)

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
