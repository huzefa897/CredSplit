"""The assignments API. Every query starts from `groups_for_user`, so another person's statement
or category is a 404 (docs/security.md). Logic lives in services.py."""

from django.db.models import Q
from rest_framework import status
from rest_framework.exceptions import ValidationError
from rest_framework.generics import get_object_or_404
from rest_framework.response import Response
from rest_framework.throttling import UserRateThrottle
from rest_framework.views import APIView

from config.pagination import PageNumberPagination
from config.throttling import FailOpenMixin, WriteRateThrottle
from groups.queries import groups_for_user
from statements.models import Statement, StatementRow

from . import services
from .models import Category, RowAssignment
from .serializers import (
    AcceptSerializer,
    AssignSerializer,
    CategoryCreateSerializer,
    CategoryRowsSerializer,
    CategorySerializer,
    CategoryUpdateSerializer,
    PreviewSerializer,
    RowsSerializer,
    VersionedSerializer,
    serialize_rows,
)


class AssignmentWriteThrottle(FailOpenMixin, UserRateThrottle):
    """Assigning is many small writes (a 200-row statement is hundreds of calls), so its own,
    higher limit than the general write limit."""

    scope = "assignments"


class BulkThrottle(FailOpenMixin, UserRateThrottle):
    """Whole-statement operations (suggest, accept all): rarer and costlier."""

    scope = "assignment_bulk"


class AssignmentPagination(PageNumberPagination):
    page_size = 100
    page_size_query_param = "pageSize"
    max_page_size = 500


def _statement(request, statement_id) -> Statement:
    queryset = Statement.objects.select_related("group").filter(
        group__in=groups_for_user(request.user)
    )
    return get_object_or_404(queryset, pk=statement_id)


def _rows_queryset(statement):
    return (
        StatementRow.objects.filter(statement=statement)
        .select_related("assignment")
        .prefetch_related("assignment__lines")
        .order_by("position")
    )


def _envelope(statement, actor, change, status_code=status.HTTP_200_OK) -> Response:
    """What every write returns: the rows that changed, the real counts and the stack flags."""
    statement = Statement.objects.get(pk=statement.pk)
    rows = _rows_queryset(statement).filter(pk__in=change.row_ids)
    return Response(
        {
            "rows": serialize_rows(statement, rows),
            "progress": services.progress(statement),
            **services.history_flags(statement, actor),
            "status": statement.status,
            "version": statement.version,
        },
        status=status_code,
    )


class WriteView(APIView):
    """Writes here count against their own limit instead of the general 30 a minute."""

    def get_throttles(self):
        throttles = [t for t in super().get_throttles() if not isinstance(t, WriteRateThrottle)]
        if self.request.method not in ("GET", "HEAD", "OPTIONS"):
            throttles.append(AssignmentWriteThrottle())
        return throttles


class BulkWriteView(WriteView):
    def get_throttles(self):
        return [*super().get_throttles(), BulkThrottle()]


def _int(params, name):
    value = params.get(name)
    if value in (None, ""):
        return None
    try:
        return int(value)
    except ValueError:
        raise ValidationError({name: ["Enter whole cents."]}) from None


def _filtered(request, queryset):
    params = request.query_params
    statuses = [s for s in params.get("status", "").split(",") if s]
    if statuses:
        bad = set(statuses) - set(RowAssignment.Status.values)
        if bad:
            raise ValidationError({"status": ["Unknown status."]})
        query = Q(assignment__status__in=statuses)
        if "unassigned" in statuses:
            query |= Q(assignment__isnull=True)
        queryset = queryset.filter(query)
    if params.get("card"):
        queryset = queryset.filter(card_last4=params["card"])
    category = params.get("category")
    if category == "none":
        queryset = queryset.filter(
            Q(assignment__isnull=True) | Q(assignment__category__isnull=True)
        )
    elif category:
        try:
            queryset = queryset.filter(assignment__category_id=category)
        except (ValueError, Exception):
            raise ValidationError({"category": ["Choose a category."]}) from None
    low, high = _int(params, "minAmount"), _int(params, "maxAmount")
    if low is not None:
        queryset = queryset.filter(amount_cents__gte=low)
    if high is not None:
        queryset = queryset.filter(amount_cents__lte=high)
    if params.get("q"):
        queryset = queryset.filter(description__icontains=params["q"][:100])
    for name, lookup in (("from", "date__gte"), ("to", "date__lte")):
        if params.get(name):
            try:
                queryset = queryset.filter(**{lookup: params[name]})
            except (ValueError, Exception):
                raise ValidationError({name: ["Enter a date as YYYY-MM-DD."]}) from None
    return queryset


class AssignmentsView(WriteView):
    """GET the statement's rows with their assignment (filtered, paginated); POST assigns."""

    def get(self, request, statement_id):
        statement = _statement(request, statement_id)
        queryset = _filtered(request, _rows_queryset(statement))
        paginator = AssignmentPagination()
        page = paginator.paginate_queryset(queryset, request, view=self)
        return paginator.get_paginated_response(serialize_rows(statement, page))

    def post(self, request, statement_id):
        statement = _statement(request, statement_id)
        serializer = AssignSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        d = serializer.validated_data
        extra = (
            {"category": str(d["categoryId"]) if d["categoryId"] else None}
            if "categoryId" in d
            else {}
        )
        change = services.assign(
            statement,
            request.user,
            row_ids=d["rowIds"],
            allocation=d["allocation"],
            version=d["version"],
            row_versions=d["rowVersions"],
            **extra,
        )
        return _envelope(statement, request.user, change)


class PreviewSplitView(WriteView):
    """POST an amount and an allocation, get each holder's part: the split table's live amounts.
    Nothing is written; the client does no money arithmetic of its own."""

    def post(self, request, statement_id):
        statement = _statement(request, statement_id)
        serializer = PreviewSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        d = serializer.validated_data
        return Response(services.preview_split(statement, d["amountCents"], d["allocation"]))


class ProgressView(APIView):
    def get(self, request, statement_id):
        statement = _statement(request, statement_id)
        return Response(
            {
                **services.progress(statement),
                **services.history_flags(statement, request.user),
                "status": statement.status,
                "version": statement.version,
            }
        )


class SummaryView(APIView):
    def get(self, request, statement_id):
        return Response(services.summary(_statement(request, statement_id)))


class _RowsAction(WriteView):
    serializer_class = RowsSerializer
    service = None

    def post(self, request, statement_id):
        statement = _statement(request, statement_id)
        serializer = self.serializer_class(data=request.data)
        serializer.is_valid(raise_exception=True)
        d = serializer.validated_data
        change = type(self).service(
            statement,
            request.user,
            row_ids=d["rowIds"],
            version=d["version"],
            row_versions=d["rowVersions"],
        )
        return _envelope(statement, request.user, change)


class SkipView(_RowsAction):
    service = staticmethod(services.skip)


class UnskipView(_RowsAction):
    service = staticmethod(services.unskip)


class RowCategoryView(WriteView):
    def post(self, request, statement_id):
        statement = _statement(request, statement_id)
        serializer = CategoryRowsSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        d = serializer.validated_data
        change = services.set_category(
            statement,
            request.user,
            row_ids=d["rowIds"],
            category=str(d["categoryId"]) if d["categoryId"] else None,
            version=d["version"],
            row_versions=d["rowVersions"],
        )
        return _envelope(statement, request.user, change)


class AcceptSuggestionsView(BulkWriteView):
    def post(self, request, statement_id):
        statement = _statement(request, statement_id)
        serializer = AcceptSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        d = serializer.validated_data
        change = services.accept_suggestions(
            statement, request.user, row_ids=d.get("rowIds"), version=d["version"]
        )
        return _envelope(statement, request.user, change)


class SuggestView(BulkWriteView):
    def post(self, request, statement_id):
        statement = _statement(request, statement_id)
        serializer = VersionedSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        change = services.suggest_from_card_defaults(
            statement, request.user, version=serializer.validated_data["version"]
        )
        return _envelope(statement, request.user, change)


class UndoView(WriteView):
    def post(self, request, statement_id):
        statement = _statement(request, statement_id)
        serializer = VersionedSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        change = services.undo(
            statement, request.user, version=serializer.validated_data["version"]
        )
        return _envelope(statement, request.user, change)


class RedoView(WriteView):
    def post(self, request, statement_id):
        statement = _statement(request, statement_id)
        serializer = VersionedSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        change = services.redo(
            statement, request.user, version=serializer.validated_data["version"]
        )
        return _envelope(statement, request.user, change)


# --- categories -------------------------------------------------------------------------------


def _category(request, category_id) -> Category:
    return get_object_or_404(Category.objects.filter(owner=request.user), pk=category_id)


class CategoriesView(APIView):
    """GET the person's categories (seeded on first use; ?includeArchived=1); POST adds one.
    Not paginated: a person's list is short."""

    pagination_class = None

    def get(self, request):
        include = request.query_params.get("includeArchived") in ("1", "true")
        categories = services.list_categories(request.user, include_archived=include)
        return Response(CategorySerializer(categories, many=True).data)

    def post(self, request):
        serializer = CategoryCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        category = services.create_category(request.user, serializer.validated_data["name"])
        return Response(CategorySerializer(category).data, status=status.HTTP_201_CREATED)


class CategoryView(APIView):
    def patch(self, request, category_id):
        category = _category(request, category_id)
        serializer = CategoryUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        d = serializer.validated_data
        category = services.update_category(
            category, request.user, name=d.get("name"), archived=d.get("archived")
        )
        return Response(CategorySerializer(category).data)

    def delete(self, request, category_id):
        services.delete_category(_category(request, category_id), request.user)
        return Response(status=status.HTTP_204_NO_CONTENT)
