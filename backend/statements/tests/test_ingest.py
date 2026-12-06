"""Uploading a PDF into a group (U1 to U4, V1, D1, D2, R1, A1, A2)."""

import logging

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from rest_framework.exceptions import NotFound

from accounts.tests.factories import make_user
from groups.tests.factories import make_group
from statements import services
from statements.errors import StatementError
from statements.models import Statement, UploadAttempt

from .factories import make_statement, synthetic_upload
from .pdfs import shapes_pdf, text_pdf
from .synthetic import default_rows

pytestmark = pytest.mark.django_db


def upload_of(data: bytes, name="march.pdf"):
    return SimpleUploadedFile(name, data, content_type="application/pdf")


def refusal(group, data, **kw):
    with pytest.raises(StatementError) as caught:
        services.ingest(group, upload_of(data), group.owner, **kw)
    return caught.value


def test_a_valid_statement_is_verified_with_every_check_passed():
    group = make_group()
    data, _ = synthetic_upload()
    statement = services.ingest(group, upload_of(data), group.owner)
    assert statement.status == Statement.Status.VERIFIED
    assert statement.verified_at is not None
    assert statement.issuer == "ANZ"
    assert statement.account_last4
    assert statement.rows.count() == len(default_rows())
    assert statement.checks["passed"] is True
    assert [c["name"] for c in statement.checks["checks"]] == [
        "balance_chain",
        "statement_arithmetic",
        "declared_totals",
        "coverage",
        "row_sanity",
    ]
    assert statement.corrections_count == 0
    assert statement.parser_version


def test_money_is_stored_as_integer_cents():
    statement = make_statement()
    row = statement.rows.get(position=0)
    assert isinstance(row.amount_cents, int)
    assert isinstance(statement.opening_balance_cents, int)
    assert all(isinstance(v, int) for v in statement.declared_totals.values())


def test_identical_rows_are_never_merged():
    statement = make_statement()
    descriptions = list(statement.rows.values_list("description", "amount_cents"))
    assert descriptions.count(("FAKE CAFE SPRINGFIELD", 450)) >= 2


def test_the_pdf_is_kept_under_a_random_name_in_private_storage(settings):
    statement = make_statement(name="my-personal-name.pdf")
    stored = settings.PRIVATE_MEDIA_ROOT / statement.pdf.name
    assert stored.read_bytes() == synthetic_upload()[0]
    assert "my-personal-name" not in statement.pdf.name
    with pytest.raises(ValueError):
        statement.pdf.url  # noqa: B018 - there is no URL for a private file


def test_every_attempt_is_logged_with_its_result_but_no_statement_content():
    group = make_group()
    statement = services.ingest(group, upload_of(synthetic_upload()[0], "may.pdf"), group.owner)
    [attempt] = UploadAttempt.objects.all()
    assert attempt.result == UploadAttempt.Result.VERIFIED
    assert attempt.file_name == "may.pdf"
    assert attempt.size == len(synthetic_upload()[0])
    assert attempt.statement == statement
    assert attempt.fingerprint == statement.fingerprint
    assert set(attempt.checks_summary.values()) == {True}


# --- refusals: each has its own code and leaves no statement and no file (U1, U3, U4) ---


@pytest.mark.parametrize(
    ("data", "code"),
    [
        (b"hello, this is not a pdf", "not_pdf"),
        (b"", "not_pdf"),
        (b"%PDF-1.4 but then nothing sensible", "not_pdf"),
        (b"%PDF-" + b"0" * (10 * 1024 * 1024), "too_large"),
        (text_pdf(["Hello"], encrypt="secret"), "encrypted"),
        (text_pdf(["Hello"], pages=31), "too_many_pages"),
        (shapes_pdf(), "no_text_layer"),
        (
            text_pdf(["Some other bank", "STATEMENT PERIOD: 01/01/25 to 31/01/25"]),
            "unsupported_format",
        ),
    ],
    ids=[
        "not_pdf",
        "empty",
        "corrupt",
        "too_large",
        "encrypted",
        "too_many_pages",
        "scanned",
        "other_bank",
    ],
)
def test_a_file_that_cannot_be_used_is_refused_with_a_code_and_logged(data, code, settings):
    group = make_group()
    error = refusal(group, data)
    assert error.status_code == 400
    assert error.code == code
    assert Statement.objects.count() == 0
    assert list(settings.PRIVATE_MEDIA_ROOT.rglob("*.pdf")) == []
    [attempt] = UploadAttempt.objects.all()
    assert (attempt.result, attempt.reason_code, attempt.statement) == ("refused", code, None)
    assert attempt.file_name == "march.pdf"


def test_a_pdf_is_recognised_by_its_bytes_not_its_name():
    group = make_group()
    statement = services.ingest(group, upload_of(synthetic_upload()[0], "notes.txt"), group.owner)
    assert statement.status == Statement.Status.VERIFIED
    assert (
        refusal(
            group,
            b"just text",
        ).code
        == "not_pdf"
    )


def test_error_bodies_and_logs_never_carry_statement_text(caplog):
    group = make_group()
    with caplog.at_level(logging.DEBUG):
        error = refusal(group, text_pdf(["ACME GROCER 0001 TESTVILLE 04/12/2025 $45.90"]))
    assert "ACME" not in str(error.detail)
    assert "ACME" not in caplog.text
    assert "march" not in caplog.text  # the file name is personal too


# --- archived groups and other people's groups (U2, A1) ---


def test_an_archived_group_refuses_uploads():
    from groups import services as group_services

    group = make_group()
    group_services.archive_group(group, group.owner)
    error = refusal(group, synthetic_upload()[0])
    assert (error.status_code, error.code) == (409, "group_archived")
    assert Statement.objects.count() == 0


def test_someone_elses_group_is_not_found():
    group = make_group()
    with pytest.raises(NotFound):
        services.ingest(group, upload_of(synthetic_upload()[0]), make_user())
    assert UploadAttempt.objects.count() == 0


# --- duplicates (D1) and replacing (D2) ---


def test_the_same_file_again_is_refused_and_points_at_the_existing_statement():
    group = make_group()
    first = services.ingest(group, upload_of(synthetic_upload()[0]), group.owner)
    error = refusal(group, synthetic_upload()[0])
    assert (error.status_code, error.code) == (409, "duplicate_file")
    assert error.detail["statementId"] == str(first.pk)
    assert Statement.objects.count() == 1


def test_the_same_file_into_another_group_of_the_owner_is_refused_too():
    owner = make_user()
    first = services.ingest(make_group(owner), upload_of(synthetic_upload()[0]), owner)
    other = make_group(owner)
    error = refusal(other, synthetic_upload()[0])
    assert error.code == "duplicate_file"
    assert error.detail["statementId"] == str(first.pk)


def different_file_same_period():
    rows = default_rows()
    rows[2] = rows[2].__class__(**{**rows[2].__dict__, "desc": "FAKE CAFE SPRINGFIELD TWO"})
    return synthetic_upload(rows)[0]


def test_a_different_file_for_the_same_period_offers_to_replace():
    group = make_group()
    first = services.ingest(group, upload_of(synthetic_upload()[0]), group.owner)
    error = refusal(group, different_file_same_period())
    assert (error.status_code, error.code) == (409, "same_period")
    assert error.detail["statementId"] == str(first.pk)
    assert error.detail["canReplace"] is True


def test_replacing_discards_the_old_statement_and_its_pdf(
    settings, django_capture_on_commit_callbacks
):
    group = make_group()
    first = services.ingest(group, upload_of(synthetic_upload()[0]), group.owner)
    old_file = settings.PRIVATE_MEDIA_ROOT / first.pdf.name
    with django_capture_on_commit_callbacks(execute=True):
        second = services.ingest(
            group, upload_of(different_file_same_period()), group.owner, replace=first
        )
    assert list(Statement.objects.all()) == [second]
    assert not old_file.exists()
    assert (settings.PRIVATE_MEDIA_ROOT / second.pdf.name).exists()
    results = sorted(UploadAttempt.objects.values_list("result", flat=True))
    assert results == ["replaced", "verified", "verified"]


def test_a_finalised_statement_cannot_be_replaced():
    group = make_group()
    first = services.ingest(group, upload_of(synthetic_upload()[0]), group.owner)
    Statement.objects.filter(pk=first.pk).update(status=Statement.Status.FINALISED)
    error = refusal(group, different_file_same_period(), replace=first)
    assert (error.status_code, error.code) == (409, "same_period")
    assert error.detail["canReplace"] is False
    assert Statement.objects.get().pk == first.pk
    plain = refusal(group, different_file_same_period())
    assert plain.detail["canReplace"] is False


def test_replace_must_name_the_statement_for_the_same_period():
    group = make_group()
    elsewhere = make_statement()  # another group's statement
    error = refusal(group, synthetic_upload()[0], replace=elsewhere)
    assert (error.status_code, error.code) == (409, "same_period")
    assert Statement.objects.get().pk == elsewhere.pk
