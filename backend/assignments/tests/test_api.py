"""The assignments API: shapes, filters, pagination, the 409 codes, a 404 for everyone else."""

import pytest
from django.test.utils import override_settings

from accounts.tests.factories import make_user
from assignments import services
from assignments.models import RowAssignment

from .factories import make_assignable, make_card

pytestmark = pytest.mark.django_db

API = "/api/v1/"


@pytest.fixture
def setup(api_client):
    statement, group, people = make_assignable()
    api_client.force_authenticate(group.owner)
    return api_client, statement, group, people


def url(statement, suffix=""):
    return f"{API}statements/{statement.id}/{suffix}"


def rows(statement, n=3):
    """The first n rows that can be split (card payments never are)."""
    return list(statement.rows.exclude(kind="payment").values_list("pk", flat=True)[:n])


def assign(client, statement, row_ids, allocation, **extra):
    statement.refresh_from_db()
    return client.post(
        url(statement, "assignments/"),
        {"rowIds": row_ids, "allocation": allocation, "version": statement.version, **extra},
        format="json",
    )


def test_signed_out_is_401(api_client):
    statement, *_ = make_assignable()
    assert api_client.get(url(statement, "assignments/")).status_code == 401
    assert api_client.get(f"{API}categories/").status_code == 401


def test_the_list_shows_unassigned_rows_with_the_refund_hint_field(setup):
    client, statement, *_ = setup
    body = client.get(url(statement, "assignments/")).json()
    assert body["count"] == statement.rows.count()
    first = body["results"][0]
    assert set(first) == {
        "id", "position", "date", "transactionDate", "description", "amountCents", "kind",
        "cardLast4", "status", "suggestedBy", "categoryId", "shares", "version",
        "refundCandidateId",
    }  # fmt: skip
    assert first["status"] == "unassigned" and first["shares"] == []


def test_assign_returns_the_changed_rows_with_amounts_progress_and_flags(setup):
    client, statement, group, (a, b) = setup
    row = statement.rows.get(amount_cents=18900)  # $189.00 over 10 shares
    response = assign(client, statement, [row.pk], {"shares": {str(a.pk): 9, str(b.pk): 1}})
    assert response.status_code == 200
    body = response.json()
    assert body["rows"][0]["status"] == "assigned"
    assert body["rows"][0]["shares"] == [
        {"memberId": str(a.pk), "shares": 9, "amountCents": 17010},
        {"memberId": str(b.pk), "shares": 1, "amountCents": 1890},
    ]
    assert body["progress"]["assigned"] == 1
    assert body["canUndo"] is True and body["canRedo"] is False
    assert body["status"] == "assigning"


def test_a_client_cannot_send_amounts_they_are_ignored_or_refused(setup):
    client, statement, group, (a, b) = setup
    response = assign(
        client, statement, rows(statement, 1), {"shares": {str(a.pk): 1}, "amountCents": 5}
    )
    assert response.status_code == 400


def test_bulk_assign_and_the_500_row_limit(setup):
    client, statement, group, (a, b) = setup
    ok = assign(client, statement, rows(statement, 10), {"combined": True})
    assert ok.status_code == 200 and len(ok.json()["rows"]) == 10
    too_many = assign(client, statement, list(range(1, 502)), {"combined": True})
    assert too_many.status_code == 400


def test_filters(setup):
    client, statement, group, (a, b) = setup
    r = rows(statement, 4)
    assign(client, statement, r[:2], {"member": str(a.pk)})
    services.skip(statement, group.owner, row_ids=r[2:3])
    cat = services.list_categories(group.owner)[0]
    services.set_category(statement, group.owner, row_ids=r[:1], category=str(cat.pk))

    def get(**params):
        return client.get(url(statement, "assignments/"), {"pageSize": 500, **params}).json()

    total = statement.rows.count()
    assert get(status="assigned")["count"] == 2
    assert get(status="skipped")["count"] == 1
    assert get(status="unassigned")["count"] == total - 3
    assert get(status="assigned,skipped")["count"] == 3
    assert get(category=str(cat.pk))["count"] == 1
    assert get(category="none")["count"] == total - 1
    assert get(card="9002")["count"] == statement.rows.filter(card_last4="9002").count()
    assert get(minAmount=100000)["count"] == statement.rows.filter(amount_cents__gte=100000).count()
    assert get(maxAmount=-1)["count"] == statement.rows.filter(amount_cents__lte=-1).count()
    assert (
        get(q="cafe")["count"] == statement.rows.filter(description__icontains="cafe").count() > 0
    )
    assert (
        get(**{"from": "2025-12-31"})["count"]
        == statement.rows.filter(date__gte="2025-12-31").count()
    )
    assert get(to="2025-12-05")["count"] == statement.rows.filter(date__lte="2025-12-05").count()


@pytest.mark.parametrize(
    "params",
    [{"status": "bogus"}, {"minAmount": "x"}, {"from": "yesterday"}, {"category": "not-a-uuid"}],
)
def test_bad_filters_are_400(setup, params):
    client, statement, *_ = setup
    assert client.get(url(statement, "assignments/"), params).status_code == 400


def test_pagination_defaults_to_100_and_page_size_is_capped_at_500(setup):
    client, statement, *_ = setup
    page = client.get(url(statement, "assignments/")).json()
    assert len(page["results"]) == min(100, statement.rows.count())
    small = client.get(url(statement, "assignments/"), {"pageSize": 5}).json()
    assert len(small["results"]) == 5 and small["next"]
    huge = client.get(url(statement, "assignments/"), {"pageSize": 100000}).json()
    assert len(huge["results"]) == statement.rows.count()  # capped at 500, and there are fewer


def test_skip_unskip_category_accept_undo_redo_endpoints(setup):
    client, statement, group, (a, b) = setup
    r = rows(statement, 2)
    cat = services.list_categories(group.owner)[0]

    def post(suffix, **body):
        statement.refresh_from_db()
        return client.post(
            url(statement, f"assignments/{suffix}/"),
            {"version": statement.version, **body},
            format="json",
        )

    assert post("skip", rowIds=r).json()["progress"]["skipped"] == 2
    assert post("unskip", rowIds=r).json()["progress"]["skipped"] == 0
    got = post("category", rowIds=r, categoryId=str(cat.pk)).json()
    assert {x["categoryId"] for x in got["rows"]} == {str(cat.pk)}
    assert post("category", rowIds=r, categoryId=None).json()["rows"][0]["categoryId"] is None
    make_card(group, "9001", default="member", default_member=b)
    assert post("suggest").json()["progress"]["suggested"] > 0
    accepted = post("accept-suggestions").json()
    assert accepted["progress"]["suggested"] == 0 and accepted["progress"]["assigned"] > 0
    undone = post("undo").json()
    assert undone["progress"]["suggested"] > 0 and undone["canRedo"] is True
    assert post("redo").json()["progress"]["suggested"] == 0
    assert post("undo").status_code == 200


def test_progress_endpoint(setup):
    client, statement, group, (a, _) = setup
    assign(client, statement, rows(statement, 2), {"member": str(a.pk)})
    body = client.get(url(statement, "progress/")).json()
    assert body["assigned"] == 2
    assert body["total"] == statement.rows.exclude(kind="payment").count()
    assert body["canUndo"] is True
    assert body["status"] == "assigning" and body["version"] == statement.version


@pytest.mark.parametrize(
    ("suffix", "body"),
    [("undo", {}), ("redo", {})],
)
def test_nothing_to_undo_or_redo_is_409_with_a_code(setup, suffix, body):
    client, statement, *_ = setup
    response = client.post(
        url(statement, f"assignments/{suffix}/"), {"version": statement.version}, format="json"
    )
    assert response.status_code == 409
    assert response.json()["code"] == f"nothing_to_{suffix}"


def test_conflict_codes(setup):
    client, statement, group, (a, b) = setup
    r = rows(statement, 1)
    stale = assign(client, statement, r, {"member": str(a.pk)}, version=999)
    assert stale.status_code == 409 and stale.json()["code"] == "stale"
    assign(client, statement, r, {"member": str(a.pk)})
    stale_rows = assign(client, statement, r, {"member": str(b.pk)}, rowVersions={str(r[0]): 0})
    assert stale_rows.status_code == 409 and stale_rows.json()["code"] == "stale_rows"
    RowAssignment.objects.get(row_id=r[0]).lines.update(member=b)
    undo = client.post(
        url(statement, "assignments/undo/"), {"version": statement.version}, format="json"
    )
    assert undo.status_code == 409 and undo.json()["code"] == "stale_undo"


def test_participants_endpoint_resolves_shares(setup):
    client, statement, group, (a, b) = setup
    assign(client, statement, rows(statement, 2), {"member": str(b.pk)})
    statement.refresh_from_db()
    path = url(statement, "participants/")
    refused = client.put(
        path, {"version": statement.version, "memberIds": [str(a.pk)]}, format="json"
    )
    assert refused.status_code == 409 and refused.json()["code"] == "members_hold_shares"
    assert refused.json()["holders"] == [{"memberId": str(b.pk), "rows": 2}]
    ok = client.put(
        path,
        {
            "version": statement.version,
            "memberIds": [str(a.pk)],
            "resolution": {"mode": "give", "memberId": str(a.pk)},
        },
        format="json",
    )
    assert ok.status_code == 200
    listed = client.get(url(statement, "assignments/"), {"status": "assigned"}).json()
    assert [s["memberId"] for x in listed["results"] for s in x["shares"]] == [str(a.pk)] * 2


# --- other people's data is a 404 -------------------------------------------------------------


def test_everything_about_another_persons_statement_is_a_404(setup):
    client, statement, group, (a, _) = setup
    client.force_authenticate(make_user())
    v = {"version": statement.version}
    assert client.get(url(statement, "assignments/")).status_code == 404
    assert client.get(url(statement, "progress/")).status_code == 404
    assert (
        client.post(
            url(statement, "assignments/"),
            {**v, "rowIds": rows(statement, 1), "allocation": {"member": str(a.pk)}},
            format="json",
        ).status_code
        == 404
    )
    for suffix in ("skip", "unskip", "category", "accept-suggestions", "suggest", "undo", "redo"):
        body = {**v, "rowIds": rows(statement, 1), "categoryId": None}
        assert (
            client.post(url(statement, f"assignments/{suffix}/"), body, format="json").status_code
            == 404
        ), suffix
    assert not RowAssignment.objects.exists()


def test_another_persons_category_is_a_404_and_cannot_be_used(setup):
    client, statement, group, (a, _) = setup
    mine = services.create_category(group.owner, "Mine")
    other = make_user()
    client.force_authenticate(other)
    path = f"{API}categories/{mine.id}/"
    assert client.patch(path, {"name": "x"}, format="json").status_code == 404
    assert client.delete(path).status_code == 404
    assert "Mine" not in [c["name"] for c in client.get(f"{API}categories/").json()]
    client.force_authenticate(group.owner)
    theirs = services.create_category(other, "Theirs")
    response = assign(
        client, statement, rows(statement, 1), {"member": str(a.pk)}, categoryId=str(theirs.pk)
    )
    assert response.status_code == 400


# --- categories -------------------------------------------------------------------------------


def test_categories_are_seeded_created_renamed_archived_and_deleted(setup):
    client, statement, group, _ = setup
    seeded = client.get(f"{API}categories/").json()
    assert [c["name"] for c in seeded][:2] == ["Groceries", "Dining"]
    created = client.post(f"{API}categories/", {"name": "Pets"}, format="json")
    assert created.status_code == 201
    pk = created.json()["id"]
    assert client.post(f"{API}categories/", {"name": "pets"}, format="json").status_code == 400
    assert (
        client.patch(f"{API}categories/{pk}/", {"name": "Animals"}, format="json").json()["name"]
        == "Animals"
    )
    assert (
        client.patch(f"{API}categories/{pk}/", {"archived": True}, format="json").json()["archived"]
        is True
    )
    assert pk not in [c["id"] for c in client.get(f"{API}categories/").json()]
    assert pk in [c["id"] for c in client.get(f"{API}categories/", {"includeArchived": "1"}).json()]
    assert client.delete(f"{API}categories/{pk}/").status_code == 204


def test_deleting_a_category_in_use_is_409_category_in_use(setup):
    client, statement, group, (a, _) = setup
    cat = services.create_category(group.owner, "Used")
    services.set_category(statement, group.owner, row_ids=rows(statement, 1), category=str(cat.pk))
    response = client.delete(f"{API}categories/{cat.id}/")
    assert response.status_code == 409 and response.json()["code"] == "category_in_use"


# --- limits -----------------------------------------------------------------------------------


def test_assignment_writes_have_their_own_higher_limit_not_the_general_write_limit(setup):
    client, statement, group, (a, b) = setup
    # More than the general 30 writes a minute must pass (a real cache, so counts carry over).
    caches = {
        "default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"},
        "health": {"BACKEND": "django.core.cache.backends.dummy.DummyCache"},
    }
    with override_settings(CACHES=caches):
        from django.core.cache import cache

        cache.clear()
        r = rows(statement, 1)
        for i in range(40):
            response = assign(client, statement, r, {"member": str(a.pk if i % 2 else b.pk)})
            assert response.status_code == 200, i


def test_suggest_is_limited_as_a_whole_statement_operation(setup):
    client, statement, *_ = setup
    caches = {
        "default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"},
        "health": {"BACKEND": "django.core.cache.backends.dummy.DummyCache"},
    }
    with override_settings(CACHES=caches):
        from django.core.cache import cache

        cache.clear()
        from rest_framework.throttling import SimpleRateThrottle

        original = SimpleRateThrottle.THROTTLE_RATES
        SimpleRateThrottle.THROTTLE_RATES = {**original, "assignment_bulk": "2/minute"}
        try:
            codes = []
            for _ in range(3):
                statement.refresh_from_db()
                codes.append(
                    client.post(
                        url(statement, "assignments/suggest/"),
                        {"version": statement.version},
                        format="json",
                    ).status_code
                )
        finally:
            SimpleRateThrottle.THROTTLE_RATES = original
    assert codes == [200, 200, 429]


def test_no_statement_text_reaches_the_logs(setup, caplog):
    import logging

    client, statement, *_ = setup
    ids = rows(statement, 3)
    texts = list(statement.rows.filter(pk__in=ids).values_list("description", flat=True))
    with caplog.at_level(logging.DEBUG):
        client.get(url(statement, "assignments/"), {"q": texts[0]})
        assert assign(client, statement, ids, {"combined": True}).status_code == 200
        client.post(
            url(statement, "assignments/undo/"), {"version": statement.version}, format="json"
        )
        client.post(
            url(statement, "assignments/suggest/"), {"version": statement.version}, format="json"
        )
    logged = caplog.text
    assert all(t not in logged for t in texts if t)


def test_summary_endpoint_shape_and_other_peoples_statements_are_404(setup):
    client, statement, group, people = setup
    body = client.get(url(statement, "summary/")).json()
    assert set(body) >= {"month", "periodStart", "periodEnd", "complete", "people", "paymentsCents"}
    assert body["complete"] is False
    assert {p["memberId"] for p in body["people"]} == {str(m.pk) for m in people}
    client.force_authenticate(make_user())
    assert client.get(url(statement, "summary/")).status_code == 404


def test_preview_splits_an_amount_by_the_one_split_function_and_writes_nothing(setup):
    client, statement, group, (a, b) = setup
    before = RowAssignment.objects.count()
    body = client.post(
        url(statement, "assignments/preview/"),
        {"amountCents": 14001, "allocation": {"shares": {str(a.pk): 9, str(b.pk): 1}}},
        format="json",
    ).json()
    assert [(p["memberId"], p["shares"], p["amountCents"]) for p in body["parts"]] == [
        (str(a.pk), 9, 12601),
        (str(b.pk), 1, 1400),
    ]
    assert body["allocatedCents"] == 14001
    assert RowAssignment.objects.count() == before


def test_preview_takes_the_same_allocations_as_assign_and_refuses_the_same_nonsense(setup):
    client, statement, group, (a, b) = setup

    def post(allocation, amount=100):
        return client.post(
            url(statement, "assignments/preview/"),
            {"amountCents": amount, "allocation": allocation},
            format="json",
        )

    combined = post({"combined": True}).json()
    assert [p["amountCents"] for p in combined["parts"]] == [50, 50]
    assert post({"member": str(b.pk)}).json()["parts"][0]["amountCents"] == 100
    assert post({"shares": {str(a.pk): 101}}).status_code == 400
    assert post({"shares": {"nobody": 1}}).status_code == 400
    assert post({"combined": True}, amount=10.5).status_code == 400
    assert post({"combined": True}, amount=-100).json()["allocatedCents"] == -100


def test_preview_is_404_for_other_peoples_statements_and_401_signed_out(setup):
    client, statement, *_ = setup
    body = {"amountCents": 100, "allocation": {"combined": True}}
    path = url(statement, "assignments/preview/")
    client.force_authenticate(make_user())
    assert client.post(path, body, format="json").status_code == 404
    client.force_authenticate(None)
    assert client.post(path, body, format="json").status_code == 401


def test_a_statement_says_when_every_row_is_assigned(setup):
    client, statement, group, people = setup
    listing = f"{API}groups/{group.id}/statements/"
    assert client.get(listing).json()["results"][0]["assignmentComplete"] is False
    ids = list(statement.rows.exclude(kind="payment").values_list("pk", flat=True))
    assert assign(client, statement, ids[:-1], {"member": str(people[0].pk)}).status_code == 200
    assert client.get(listing).json()["results"][0]["assignmentComplete"] is False
    assert assign(client, statement, ids[-1:], {"member": str(people[0].pk)}).status_code == 200
    assert client.get(listing).json()["results"][0]["assignmentComplete"] is True
    detail = client.get(f"{API}statements/{statement.id}/").json()
    assert detail["assignmentComplete"] is True


def test_card_payments_are_never_split_and_never_counted(setup):
    client, statement, group, people = setup
    payment = statement.rows.filter(kind="payment").first()
    ids = rows(statement, 1000)
    refused = assign(client, statement, [payment.pk], {"member": str(people[0].pk)})
    assert refused.status_code == 400
    body = client.get(url(statement, "summary/")).json()
    assert body["progress"]["total"] == len(ids)
    assert assign(client, statement, ids, {"member": str(people[0].pk)}).status_code == 200
    body = client.get(url(statement, "summary/")).json()
    assert body["complete"] is True
    listing = f"{API}groups/{group.id}/statements/"
    assert client.get(listing).json()["results"][0]["assignmentComplete"] is True
