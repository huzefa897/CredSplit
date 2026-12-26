"""The statements API. Every query starts from `groups_for_user`, so another person's statement,
row, PDF or history is a 404 (docs/security.md). Logic lives in services.py."""

from django.db import transaction
from django.db.models import Count, Q
from django.http import FileResponse
from rest_framework import status
from rest_framework.generics import get_object_or_404
from rest_framework.parsers import MultiPartParser
from rest_framework.response import Response
from rest_framework.throttling import UserRateThrottle
from rest_framework.views import APIView

from config.pagination import PageNumberPagination
from config.throttling import FailOpenMixin
from groups.models import ExpenseGroup
from groups.queries import groups_for_user

from . import services
from .errors import refused
from .limits import MAX_UPLOAD_BYTES
from .models import Statement, UploadAttempt
from .serializers import (
    ConfirmKindsSerializer,
    DeclaredTotalsSerializer,
    ParticipantsSerializer,
    RowAddSerializer,
    RowEditSerializer,
    StatementDetailSerializer,
    StatementRowSerializer,
    StatementSerializer,
    UploadAttemptSerializer,
    UploadSerializer,
    VersionedSerializer,
)

# Room for the multipart envelope around a file at the size limit.
MAX_BODY_BYTES = MAX_UPLOAD_BYTES + 256 * 1024


def _group(request, group_id) -> ExpenseGroup:
    return get_object_or_404(groups_for_user(request.user), pk=group_id)


def _statement(request, statement_id) -> Statement:
    queryset = Statement.objects.select_related("group").filter(
        group__in=groups_for_user(request.user)
    )
    return get_object_or_404(queryset, pk=statement_id)


def _detail(statement, status_code=status.HTTP_200_OK) -> Response:
    statement = (
        Statement.objects.select_related("group")
        .prefetch_related("participants", "corrections__actor")
        .get(pk=statement.pk)
    )
    return Response(StatementDetailSerializer(statement).data, status=status_code)


class UploadRateThrottle(FailOpenMixin, UserRateThrottle):
    """Uploads are the costliest request (PDF parsing): their own, stricter limit per person."""

    scope = "uploads"


class GroupStatementsView(APIView):
    """GET the group's statements; POST a PDF into it."""

    parser_classes = [MultiPartParser]

    def get_throttles(self):
        throttles = super().get_throttles()
        if self.request.method == "POST":
            throttles.append(UploadRateThrottle())
        return throttles

    def get(self, request, group_id):
        group = _group(request, group_id)
        queryset = (
            Statement.objects.filter(group=group)
            .annotate(
                row_count=Count("rows"),
                # Card payments are never split, so they are left out of "every row assigned".
                split_count=Count("rows", filter=~Q(rows__kind="payment")),
                assigned_count=Count(
                    "rows",
                    filter=Q(rows__assignment__status="assigned") & ~Q(rows__kind="payment"),
                ),
            )
            .order_by("-period_end", "-created_at")
        )
        paginator = PageNumberPagination()
        page = paginator.paginate_queryset(queryset, request, view=self)
        return paginator.get_paginated_response(StatementSerializer(page, many=True).data)

    def post(self, request, group_id):
        group = _group(request, group_id)
        length = request.META.get("CONTENT_LENGTH")
        if length and length.isdigit() and int(length) > MAX_BODY_BYTES:
            raise refused("too_large", "This file is larger than 10 MB.")
        serializer = UploadSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        replace = None
        if data.get("replaces"):
            replace = get_object_or_404(Statement.objects.filter(group=group), pk=data["replaces"])
        statement = services.ingest(
            group,
            data["file"],
            request.user,
            replace=replace,
            confirm_account=data["confirmAccount"],
        )
        return _detail(statement, status.HTTP_201_CREATED)


class UploadAttemptsView(APIView):
    def get(self, request, group_id):
        group = _group(request, group_id)
        paginator = PageNumberPagination()
        page = paginator.paginate_queryset(UploadAttempt.objects.filter(group=group), request)
        return paginator.get_paginated_response(UploadAttemptSerializer(page, many=True).data)


class StatementView(APIView):
    """GET one statement, PATCH its declared totals, DELETE (discard) it."""

    def get(self, request, statement_id):
        return _detail(_statement(request, statement_id))

    def patch(self, request, statement_id):
        statement = _statement(request, statement_id)
        serializer = DeclaredTotalsSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        with transaction.atomic():  # one PATCH is one change
            version = data["version"]
            for name, cents in data["declaredTotals"].items():
                statement = services.set_declared_total(
                    statement, request.user, version, name=name, cents=cents
                )
                version = statement.version
        return _detail(statement)

    def delete(self, request, statement_id):
        services.discard(_statement(request, statement_id), request.user)
        return Response(status=status.HTTP_204_NO_CONTENT)


class RowsView(APIView):
    """GET every row (bounded by the page limit, so not paginated); POST adds a row."""

    def get(self, request, statement_id):
        statement = _statement(request, statement_id)
        return Response(StatementRowSerializer(statement.rows.all(), many=True).data)

    def post(self, request, statement_id):
        statement = _statement(request, statement_id)
        serializer = RowAddSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        d = serializer.validated_data
        statement = services.add_row(
            statement,
            request.user,
            d["version"],
            page=d["page"],
            line_index=d["lineIndex"],
            kind_value=d["kind"],
            row_date=d["date"],
            description=d["description"],
            amount_cents=d["amountCents"],
            balance_cents=d["balanceCents"],
            transaction_date=d.get("transactionDate"),
            card_last4=d.get("cardLast4"),
        )
        return _detail(statement, status.HTTP_201_CREATED)


class RowView(APIView):
    def patch(self, request, statement_id, row_id):
        statement = _statement(request, statement_id)
        serializer = RowEditSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        statement = services.edit_row(
            statement,
            row_id,
            request.user,
            serializer.validated_data["version"],
            **serializer.changes(),
        )
        return _detail(statement)

    def delete(self, request, statement_id, row_id):
        statement = _statement(request, statement_id)
        version = VersionedSerializer(data=request.data)
        version.is_valid(raise_exception=True)
        statement = services.remove_row(
            statement, row_id, request.user, version.validated_data["version"]
        )
        return _detail(statement)


class ConfirmKindsView(APIView):
    def post(self, request, statement_id):
        statement = _statement(request, statement_id)
        serializer = ConfirmKindsSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        d = serializer.validated_data
        return _detail(services.confirm_kinds(statement, request.user, d["version"], d["rowIds"]))


class ParticipantsView(APIView):
    def put(self, request, statement_id):
        statement = _statement(request, statement_id)
        serializer = ParticipantsSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        d = serializer.validated_data
        statement = services.set_participants(
            statement, request.user, d["version"], d["memberIds"], resolution=d.get("resolution")
        )
        return _detail(statement)


class ReprocessView(APIView):
    def post(self, request, statement_id):
        statement = _statement(request, statement_id)
        serializer = VersionedSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        version = serializer.validated_data["version"]
        return _detail(services.reprocess(statement, request.user, version))


class PdfView(APIView):
    """The kept PDF, to its owner only, as a download (never inline, never a public URL)."""

    def get(self, request, statement_id):
        statement = _statement(request, statement_id)
        response = FileResponse(
            statement.pdf.open("rb"),
            content_type="application/pdf",
            as_attachment=True,
            filename="statement.pdf",  # the uploaded name is personal and isn't kept
        )
        response["X-Content-Type-Options"] = "nosniff"
        return response
