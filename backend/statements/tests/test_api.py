"""The statements API: every refusal code, every route's 404 for another person, the PDF."""

from datetime import date

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test.utils import override_settings

from accounts.tests.factories import make_user
from groups.tests.factories import make_group, make_member
from statements.models import Statement

from .factories import make_statement, synthetic_upload
from .pdfs import shapes_pdf, text_pdf
from .test_corrections import damaged, original_rows

pytestmark = pytest.mark.django_db

API = "/api/v1/"


def upload(client, group, data=None, name="may.pdf", **fields):
    file = SimpleUploadedFile(name, data if data is not None else synthetic_upload()[0])
    return client.post(
        f"{API}groups/{group.id}/statements/", {"file": file, **fields}, format="multipart"
    )


@pytest.fixture
def group(user):
    return make_group(user)


# --- upload ---


def test_signed_out_is_401(api_client, group):
    assert api_client.get(f"{API}groups/{group.id}/statements/").status_code == 401
    assert api_client.get(f"{API}statements/{make_statement().id}/").status_code == 401


def test_uploading_a_valid_statement_returns_the_verified_detail(signed_in_client, group):
    response = upload(signed_in_client, group)
    assert response.status_code == 201
    body = response.json()
    assert body["status"] == "verified"
    assert body["groupId"] == str(group.id)
    assert body["issuer"] == "ANZ"
    assert body["accountLast4"]
    assert body["rowCount"] > 10
    assert body["version"] == 1
    assert [c["name"] for c in body["checks"]] == [
        "balance_chain",
        "statement_arithmetic",
        "declared_totals",
        "coverage",
        "row_sanity",
    ]
    assert all(c["passed"] for c in body["checks"])
    assert body["unmatchedLines"] == [] and body["kindReviewRowIds"] == []
    assert body["participantIds"] == [] and body["corrections"] == []
    assert isinstance(body["openingBalanceCents"], int)
    assert set(body["declaredTotals"]) == {"debits", "interest", "credits"}
    assert "pdf" not in body and "textLines" not in body and "fingerprint" not in body


@pytest.mark.parametrize(
    ("data", "code"),
    [
        (b"not a pdf", "not_pdf"),
        (b"%PDF-" + b"0" * (10 * 1024 * 1024), "too_large"),
        (text_pdf(["Hello"], encrypt="secret"), "encrypted"),
        (text_pdf(["Hello"], pages=31), "too_many_pages"),
        (shapes_pdf(), "no_text_layer"),
        (text_pdf(["Hello", "STATEMENT PERIOD: 01/01/25 to 31/01/25"]), "unsupported_format"),
    ],
)
def test_each_unusable_file_is_a_400_with_its_code(signed_in_client, group, data, code):
    response = upload(signed_in_client, group, data)
    assert response.status_code == 400
    assert response.json()["code"] == code
    assert "Hello" not in response.content.decode()


def test_a_missing_file_is_a_field_error(signed_in_client, group):
    response = signed_in_client.post(f"{API}groups/{group.id}/statements/", {}, format="multipart")
    assert response.status_code == 400
    assert "file" in response.json()


def test_a_huge_body_is_refused_before_it_is_read(signed_in_client, group):
    response = signed_in_client.post(
        f"{API}groups/{group.id}/statements/",
        {"file": SimpleUploadedFile("big.pdf", b"%PDF-" + b"0" * 11 * 1024 * 1024)},
        format="multipart",
    )
    assert (response.status_code, response.json()["code"]) == (400, "too_large")


def test_the_same_file_is_409_duplicate_file_with_the_existing_id(signed_in_client, group):
    first = upload(signed_in_client, group).json()
    response = upload(signed_in_client, group)
    assert response.status_code == 409
    assert response.json()["code"] == "duplicate_file"
    assert response.json()["statementId"] == first["id"]


def different_file():
    from .synthetic import default_rows

    rows = default_rows()
    rows[2] = rows[2].__class__(**{**rows[2].__dict__, "desc": "FAKE CAFE SPRINGFIELD TWO"})
    return synthetic_upload(rows)[0]


def test_same_period_offers_replace_and_replace_works(signed_in_client, group):
    first = upload(signed_in_client, group).json()
    clash = upload(signed_in_client, group, different_file())
    assert clash.status_code == 409
    assert clash.json() == {
        "detail": clash.json()["detail"],
        "code": "same_period",
        "statementId": first["id"],
        "canReplace": True,
    }
    replaced = upload(signed_in_client, group, different_file(), replaces=first["id"])
    assert replaced.status_code == 201
    assert Statement.objects.get().pk != first["id"]


def test_another_account_is_409_account_changed_until_confirmed(signed_in_client, user):
    group = make_group(user, account_last4="1234")
    response = upload(signed_in_client, group)
    assert response.status_code == 409
    body = response.json()
    assert (body["code"], body["current"]) == ("account_changed", "1234")
    assert body["new"]
    confirmed = upload(signed_in_client, group, confirmAccount="true")
    assert confirmed.status_code == 201


def test_an_archived_group_is_409(signed_in_client, group):
    signed_in_client.post(f"{API}groups/{group.id}/archive/")
    response = upload(signed_in_client, group)
    assert (response.status_code, response.json()["code"]) == (409, "group_archived")


def test_uploads_are_rate_limited_per_person(signed_in_client, group):
    cache = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}
    with override_settings(CACHES={**cache, "health": cache["default"]}):
        from django.core.cache import cache as default_cache

        default_cache.clear()
        statuses = [
            signed_in_client.post(
                f"{API}groups/{group.id}/statements/",
                {"file": SimpleUploadedFile("x.pdf", b"nope")},
                format="multipart",
            ).status_code
            for _ in range(12)
        ]
    assert statuses[:10] == [400] * 10
    assert 429 in statuses[10:]


# --- lists and reads ---


def test_statements_and_history_are_listed(signed_in_client, group):
    upload(signed_in_client, group)
    upload(signed_in_client, group, b"nope")
    statements = signed_in_client.get(f"{API}groups/{group.id}/statements/").json()
    assert statements["count"] == 1
    assert statements["results"][0]["rowCount"] > 10
    attempts = signed_in_client.get(f"{API}groups/{group.id}/upload-attempts/").json()
    assert [a["result"] for a in attempts["results"]] == ["refused", "verified"]
    assert attempts["results"][0]["reasonCode"] == "not_pdf"
    assert attempts["results"][1]["fileName"] == "may.pdf"
    assert attempts["results"][1]["statementId"] == statements["results"][0]["id"]


def test_rows_are_listed_in_order_with_their_pdf_text(signed_in_client, user):
    statement = make_statement(make_group(user))
    rows = signed_in_client.get(f"{API}statements/{statement.id}/rows/").json()
    assert len(rows) == statement.rows.count()
    first = rows[0]
    assert first["position"] == 0
    assert isinstance(first["amountCents"], int) and isinstance(first["balanceCents"], int)
    assert first["sourceText"].startswith(first["date"][8:] + "/")
    assert first["origin"] == "parsed" and first["kindNeedsReview"] is False
    assert [r["position"] for r in rows] == sorted(r["position"] for r in rows)


# --- corrections ---


def broken(user, i=3, name="digit"):
    return make_statement(make_group(user), mutate=damaged(name, i))


def test_a_review_is_fixed_through_the_api(signed_in_client, user):
    statement = broken(user)
    truth = original_rows(None)[3]
    detail = signed_in_client.get(f"{API}statements/{statement.id}/").json()
    assert detail["status"] == "in_review"
    failing = [c for c in detail["checks"] if not c["passed"]]
    assert failing and failing[0]["rowIds"]
    row_id = failing[0]["rowIds"][0]
    response = signed_in_client.patch(
        f"{API}statements/{statement.id}/rows/{row_id}/",
        {"version": detail["version"], "amountCents": truth.amount_cents},
        format="json",
    )
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "verified"
    assert body["version"] == detail["version"] + 1
    [correction] = body["corrections"]
    assert (correction["action"], correction["field"], correction["after"]) == (
        "edit",
        "amount_cents",
        truth.amount_cents,
    )


def test_a_stale_write_is_409_stale(signed_in_client, user):
    statement = broken(user)
    row = statement.rows.get(position=3)
    url = f"{API}statements/{statement.id}/rows/{row.id}/"
    ok = signed_in_client.patch(url, {"version": 1, "amountCents": 5}, format="json")
    assert ok.status_code == 200
    stale = signed_in_client.patch(url, {"version": 1, "amountCents": 6}, format="json")
    assert (stale.status_code, stale.json()["code"]) == (409, "stale")


def test_a_verified_statement_is_409_locked(signed_in_client, user):
    statement = make_statement(make_group(user))
    row = statement.rows.get(position=0)
    response = signed_in_client.patch(
        f"{API}statements/{statement.id}/rows/{row.id}/",
        {"version": 1, "description": "CHANGED"},
        format="json",
    )
    assert (response.status_code, response.json()["code"]) == (409, "statement_locked")


@pytest.mark.parametrize(
    "body",
    [
        {"amountCents": 1},  # no version
        {"version": 1, "amountCents": 4.5},
        {"version": 1, "kind": "gift"},
        {"version": 0, "amountCents": 1},
    ],
)
def test_invalid_edits_are_400(signed_in_client, user, body):
    statement = broken(user)
    row = statement.rows.get(position=3)
    url = f"{API}statements/{statement.id}/rows/{row.id}/"
    assert signed_in_client.patch(url, body, format="json").status_code == 400


def test_a_dropped_row_is_added_back_and_a_duplicate_removed(signed_in_client, user):
    dropped = broken(user, 3, "drop")
    detail = signed_in_client.get(f"{API}statements/{dropped.id}/").json()
    [line] = detail["unmatchedLines"]
    truth = original_rows(None)[3]
    response = signed_in_client.post(
        f"{API}statements/{dropped.id}/rows/",
        {
            "version": detail["version"],
            "page": line["page"],
            "lineIndex": line["lineIndex"],
            "date": truth.date.isoformat(),
            "description": truth.description,
            "amountCents": truth.amount_cents,
            "balanceCents": truth.balance_cents,
            "kind": truth.kind,
        },
        format="json",
    )
    assert response.status_code == 201
    assert response.json()["status"] == "verified"

    twin = broken(user, 3, "duplicate")
    row = twin.rows.get(position=4)
    removed = signed_in_client.delete(
        f"{API}statements/{twin.id}/rows/{row.id}/", {"version": 1}, format="json"
    )
    assert removed.status_code == 200
    assert removed.json()["status"] == "verified"


def test_a_row_that_is_not_an_unmatched_line_is_400(signed_in_client, user):
    statement = broken(user, 3, "drop")
    response = signed_in_client.post(
        f"{API}statements/{statement.id}/rows/",
        {
            "version": 1,
            "page": 1,
            "lineIndex": 0,
            "date": "2025-12-05",
            "description": "X",
            "amountCents": 100,
            "balanceCents": 100,
            "kind": "purchase",
        },
        format="json",
    )
    assert response.status_code == 400


def test_declared_totals_and_kind_confirmation_and_reprocess(signed_in_client, user):
    statement = make_statement(make_group(user))
    Statement.objects.filter(pk=statement.pk).update(
        status="in_review",
        declared_totals={k: v for k, v in statement.declared_totals.items() if k != "debits"},
    )
    truth = statement.declared_totals["debits"]
    response = signed_in_client.patch(
        f"{API}statements/{statement.id}/",
        {"version": 1, "declaredTotals": {"debits": truth}},
        format="json",
    )
    assert response.status_code == 200 and response.json()["status"] == "verified"

    again = signed_in_client.post(
        f"{API}statements/{statement.id}/reprocess/",
        {"version": Statement.objects.get(pk=statement.pk).version},
        format="json",
    )
    assert again.status_code == 409 and again.json()["code"] == "statement_locked"

    flagged = broken(user)
    reprocessed = signed_in_client.post(
        f"{API}statements/{flagged.id}/reprocess/",
        {"version": flagged.version},
        format="json",
    )
    assert reprocessed.status_code == 200  # re-read from the PDF: the damage is gone
    assert reprocessed.json()["status"] == "verified"

    nothing = signed_in_client.post(
        f"{API}statements/{flagged.id}/confirm-kinds/",
        {"version": 1, "rowIds": []},
        format="json",
    )
    assert nothing.status_code == 400


# --- participants and discard ---


def test_participants_are_set_through_the_api(signed_in_client, user):
    group = make_group(user)
    member = make_member(group)
    statement = make_statement(group)
    url = f"{API}statements/{statement.id}/participants/"
    response = signed_in_client.put(
        url, {"version": 1, "memberIds": [str(member.id)]}, format="json"
    )
    assert response.status_code == 200
    assert response.json()["participantIds"] == [str(member.id)]
    empty = signed_in_client.put(url, {"version": 2, "memberIds": []}, format="json")
    assert empty.status_code == 400
    stale = signed_in_client.put(url, {"version": 1, "memberIds": [str(member.id)]}, format="json")
    assert (stale.status_code, stale.json()["code"]) == (409, "stale")


def test_discarding_is_204_and_a_finalised_statement_is_409(signed_in_client, user):
    statement = make_statement(make_group(user))
    Statement.objects.filter(pk=statement.pk).update(status="finalised")
    locked = signed_in_client.delete(f"{API}statements/{statement.id}/")
    assert (locked.status_code, locked.json()["code"]) == (409, "statement_finalised")
    Statement.objects.filter(pk=statement.pk).update(status="verified")
    assert signed_in_client.delete(f"{API}statements/{statement.id}/").status_code == 204
    assert signed_in_client.get(f"{API}statements/{statement.id}/").status_code == 404


def test_an_overlapping_period_is_a_warning_not_a_block(signed_in_client, user):
    group = make_group(user)
    one = make_statement(group)
    other = make_statement(make_group(user))
    Statement.objects.filter(pk=other.pk).update(
        group=group, period_start=date(2025, 12, 20), period_end=date(2026, 1, 20)
    )
    warnings = signed_in_client.get(f"{API}statements/{one.id}/").json()["warnings"]
    assert [(w["code"], w["statementId"]) for w in warnings] == [
        ("overlapping_period", str(other.id))
    ]
    assert signed_in_client.get(f"{API}statements/{other.id}/").json()["warnings"]
    assert make_statement(make_group(user)).pk  # nothing blocks another statement


# --- the PDF ---


def test_the_pdf_is_a_private_download(signed_in_client, user):
    statement = make_statement(make_group(user), name="my-private-name.pdf")
    response = signed_in_client.get(f"{API}statements/{statement.id}/pdf/")
    assert response.status_code == 200
    assert response["Content-Type"] == "application/pdf"
    disposition = response["Content-Disposition"]
    assert disposition.startswith("attachment")
    assert "my-private-name" not in disposition
    assert "no-store" in response["Cache-Control"]
    assert b"".join(response.streaming_content) == synthetic_upload()[0]


# --- another person's data is a 404 everywhere ---


def test_every_route_is_404_for_another_person(api_client, user):
    mine = make_statement(make_group(user))
    row = mine.rows.first()
    api_client.force_authenticate(make_user())
    gid, sid = mine.group_id, mine.id
    version = {"version": 1}
    routes = [
        ("get", f"groups/{gid}/statements/", None),
        ("post", f"groups/{gid}/statements/", None),
        ("get", f"groups/{gid}/upload-attempts/", None),
        ("get", f"statements/{sid}/", None),
        ("patch", f"statements/{sid}/", {**version, "declaredTotals": {"debits": 1}}),
        ("delete", f"statements/{sid}/", None),
        ("get", f"statements/{sid}/rows/", None),
        ("post", f"statements/{sid}/rows/", {}),
        ("patch", f"statements/{sid}/rows/{row.id}/", {**version, "description": "X"}),
        ("delete", f"statements/{sid}/rows/{row.id}/", version),
        ("post", f"statements/{sid}/confirm-kinds/", {**version, "rowIds": [str(row.id)]}),
        ("put", f"statements/{sid}/participants/", {**version, "memberIds": []}),
        ("post", f"statements/{sid}/reprocess/", version),
        ("get", f"statements/{sid}/pdf/", None),
    ]
    for method, path, body in routes:
        response = getattr(api_client, method)(f"{API}{path}", body, format="json")
        assert response.status_code == 404, (method, path, response.status_code)
    assert Statement.objects.filter(pk=sid).exists()


def test_replacing_names_only_a_statement_of_this_group(signed_in_client, group, user):
    elsewhere = make_statement(make_group(user))
    response = upload(signed_in_client, group, replaces=str(elsewhere.id))
    assert response.status_code == 404
