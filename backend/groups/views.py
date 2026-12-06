from django.db import transaction
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.generics import get_object_or_404
from rest_framework.response import Response

from . import services
from .models import GroupCard, Member
from .queries import groups_for_user
from .serializers import (
    GroupCardSerializer,
    GroupDetailSerializer,
    GroupSerializer,
    MemberSerializer,
)


class GroupViewSet(viewsets.ModelViewSet):
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]

    def get_queryset(self):
        qs = groups_for_user(self.request.user).prefetch_related("members__group")
        if self.action == "list":
            archived = self.request.query_params.get("archived") == "true"
            qs = qs.filter(archived_at__isnull=not archived)
        return qs

    def get_serializer_class(self):
        return GroupSerializer if self.action == "list" else GroupDetailSerializer

    def _detail(self, group, status_code=status.HTTP_200_OK):
        group = self.get_queryset().get(pk=group.pk)
        return Response(GroupDetailSerializer(group).data, status=status_code)

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        group = services.create_group(request.user, data["name"], data["time_zone"])
        return self._detail(group, status.HTTP_201_CREATED)

    def partial_update(self, request, *args, **kwargs):
        group = self.get_object()
        serializer = self.get_serializer(group, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        services.update_group(
            group, request.user, name=data.get("name"), time_zone=data.get("time_zone")
        )
        return self._detail(group)

    def destroy(self, request, *args, **kwargs):
        return Response(status=status.HTTP_405_METHOD_NOT_ALLOWED)

    @action(detail=True, methods=["post"])
    def archive(self, request, pk=None):
        group = services.archive_group(self.get_object(), request.user)
        return self._detail(group)

    @action(detail=True, methods=["post"])
    def restore(self, request, pk=None):
        group = services.restore_group(self.get_object(), request.user)
        return self._detail(group)

    @action(detail=True, methods=["post"], url_path="members")
    def add_member(self, request, pk=None):
        group = self.get_object()
        serializer = MemberSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        member = services.add_member(group, request.user, serializer.validated_data["name"])
        return Response(MemberSerializer(member).data, status=status.HTTP_201_CREATED)

    @action(
        detail=True,
        methods=["patch", "delete"],
        url_path=r"members/(?P<member_id>[0-9a-f-]+)",
    )
    def member(self, request, pk=None, member_id=None):
        group = self.get_object()
        member = get_object_or_404(
            Member.objects.select_related("group"), pk=member_id, group=group
        )
        if request.method == "DELETE":
            services.delete_member(member, request.user)
            return Response(status=status.HTTP_204_NO_CONTENT)
        serializer = MemberSerializer(member, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        # One PATCH is one change: a refused part undoes the parts before it.
        with transaction.atomic():
            if "name" in data:
                services.rename_member(member, request.user, data["name"])
            if "is_active" in data:
                services.set_member_active(member, request.user, data["is_active"])
        return Response(MemberSerializer(member).data)

    @action(detail=True, methods=["get"], url_path="cards")
    def cards(self, request, pk=None):
        group = self.get_object()
        page = self.paginate_queryset(group.cards.all())
        return self.get_paginated_response(GroupCardSerializer(page, many=True).data)

    @action(detail=True, methods=["patch"], url_path=r"cards/(?P<card_id>[0-9a-f-]+)")
    def card(self, request, pk=None, card_id=None):
        group = self.get_object()
        card = get_object_or_404(GroupCard.objects.select_related("group"), pk=card_id, group=group)
        serializer = GroupCardSerializer(card, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        member = None
        kwargs = {"label": data.get("label"), "default": data.get("default")}
        if "default_member_id" in data:
            member_id = data["default_member_id"]
            member = Member.objects.filter(pk=member_id, group=group).first() if member_id else None
            if member_id and member is None:
                return Response(
                    {"defaultMemberId": ["Choose a member of this group."]},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            kwargs["default_member"] = member
        card = services.update_card(card, request.user, **kwargs)
        return Response(GroupCardSerializer(card).data)
