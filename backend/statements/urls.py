from django.urls import path

from . import views

# Mounted under /api/v1/ (config/urls.py).
urlpatterns = [
    path(
        "groups/<uuid:group_id>/statements/",
        views.GroupStatementsView.as_view(),
        name="group-statements",
    ),
    path(
        "groups/<uuid:group_id>/upload-attempts/",
        views.UploadAttemptsView.as_view(),
        name="group-upload-attempts",
    ),
    path("statements/<uuid:statement_id>/", views.StatementView.as_view(), name="statement"),
    path("statements/<uuid:statement_id>/rows/", views.RowsView.as_view(), name="statement-rows"),
    path(
        "statements/<uuid:statement_id>/rows/<int:row_id>/",
        views.RowView.as_view(),
        name="statement-row",
    ),
    path(
        "statements/<uuid:statement_id>/confirm-kinds/",
        views.ConfirmKindsView.as_view(),
        name="statement-confirm-kinds",
    ),
    path(
        "statements/<uuid:statement_id>/participants/",
        views.ParticipantsView.as_view(),
        name="statement-participants",
    ),
    path(
        "statements/<uuid:statement_id>/reprocess/",
        views.ReprocessView.as_view(),
        name="statement-reprocess",
    ),
    path("statements/<uuid:statement_id>/pdf/", views.PdfView.as_view(), name="statement-pdf"),
]
