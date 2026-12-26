from django.urls import path

from . import views

# Mounted under /api/v1/ (config/urls.py).
urlpatterns = [
    path(
        "statements/<uuid:statement_id>/assignments/",
        views.AssignmentsView.as_view(),
        name="statement-assignments",
    ),
    path(
        "statements/<uuid:statement_id>/assignments/preview/",
        views.PreviewSplitView.as_view(),
        name="assignments-preview",
    ),
    path(
        "statements/<uuid:statement_id>/progress/",
        views.ProgressView.as_view(),
        name="statement-progress",
    ),
    path(
        "statements/<uuid:statement_id>/summary/",
        views.SummaryView.as_view(),
        name="statement-summary",
    ),
    path(
        "statements/<uuid:statement_id>/assignments/skip/",
        views.SkipView.as_view(),
        name="assignments-skip",
    ),
    path(
        "statements/<uuid:statement_id>/assignments/unskip/",
        views.UnskipView.as_view(),
        name="assignments-unskip",
    ),
    path(
        "statements/<uuid:statement_id>/assignments/category/",
        views.RowCategoryView.as_view(),
        name="assignments-category",
    ),
    path(
        "statements/<uuid:statement_id>/assignments/accept-suggestions/",
        views.AcceptSuggestionsView.as_view(),
        name="assignments-accept",
    ),
    path(
        "statements/<uuid:statement_id>/assignments/suggest/",
        views.SuggestView.as_view(),
        name="assignments-suggest",
    ),
    path(
        "statements/<uuid:statement_id>/assignments/undo/",
        views.UndoView.as_view(),
        name="assignments-undo",
    ),
    path(
        "statements/<uuid:statement_id>/assignments/redo/",
        views.RedoView.as_view(),
        name="assignments-redo",
    ),
    path("categories/", views.CategoriesView.as_view(), name="categories"),
    path("categories/<uuid:category_id>/", views.CategoryView.as_view(), name="category"),
]
