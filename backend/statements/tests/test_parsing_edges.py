"""Edge cases built from hand-made words: the real statements never wrap or split "CR"."""

from datetime import date

from statements.extraction.anz import AnzParser
from statements.extraction.kinds import classify
from statements.extraction.model import Kind

from .words import continuation, header, row, summary_page


def test_cr_split_across_words_is_joined():
    page2 = [
        *header(100),
        *row(
            115,
            "08/12/2025",
            "08/12/2025",
            "9000",
            "PAYMENT - THANK YOU",
            [("$10.00C", 436, 475), ("R", 475.5, 481)],
            "$90.00",
        ),
    ]
    stmt = AnzParser().parse([summary_page(opening=10_000, credits=1000, closing=9000), page2])
    assert [t.amount_cents for t in stmt.transactions] == [-1000]
    assert stmt.transactions[0].kind is Kind.PAYMENT
    assert stmt.transactions[0].balance_cents == 9000


def test_wrapped_description_is_merged_into_row_above():
    page2 = [
        *header(100),
        *row(
            115,
            "08/12/2025",
            "08/12/2025",
            "9001",
            "ACME GROCER",
            [("$5.00", 440, 470.6)],
            "$105.00",
        ),
        *continuation(127, "TESTVILLE NSW"),
    ]
    stmt = AnzParser().parse([summary_page(opening=10_000, debits=500, closing=10_500), page2])
    (t,) = stmt.transactions
    assert t.description_raw == "ACME GROCER TESTVILLE NSW"
    assert t.source_text.endswith("\nTESTVILLE NSW")
    assert len(stmt.transactions) == 1


def test_wrapped_description_that_breaks_across_pages():
    page2 = [
        *header(100),
        *row(
            115,
            "08/12/2025",
            "08/12/2025",
            "9001",
            "ACME GROCER",
            [("$5.00", 440, 470.6)],
            "$105.00",
        ),
    ]
    page3 = [
        *header(100),
        *continuation(115, "TESTVILLE NSW"),
        *row(
            127, "09/12/2025", "09/12/2025", "9001", "FAKE CAFE", [("$4.00", 440, 470.6)], "$109.00"
        ),
    ]
    stmt = AnzParser().parse(
        [summary_page(opening=10_000, debits=900, closing=10_900), page2, page3]
    )
    assert [t.description_raw for t in stmt.transactions] == [
        "ACME GROCER TESTVILLE NSW",
        "FAKE CAFE",
    ]


def test_unparseable_dated_row_is_logged_not_dropped_silently():
    bad = row(
        115, "08/12/2025", "08/12/2025", "9001", "ACME GROCER", [("$5.0x", 440, 470.6)], "$105.00"
    )
    stmt = AnzParser().parse([summary_page(), [*header(100), *bad]])
    assert stmt.transactions == []
    assert [
        s.reason.startswith("UNPARSED") for s in stmt.skipped if s.text.startswith("08/12")
    ] == [True]


def test_reference_code_in_right_margin_is_ignored():
    r = row(
        115, "08/12/2025", "08/12/2025", "9001", "ACME GROCER", [("$5.00", 440, 470.6)], "$105.00"
    )
    r.append(r[0].__class__("SYNTHREF-0000000000", 568, 640, 116, 124))
    stmt = AnzParser().parse(
        [summary_page(opening=10_000, debits=500, closing=10_500), [*header(100), *r]]
    )
    assert "SYNTHREF" not in stmt.transactions[0].source_text


def test_classify_rules():
    assert classify("PAYMENT - THANK YOU", -100) is Kind.PAYMENT
    assert classify("PURCHASE INTEREST", 100) is Kind.INTEREST
    assert classify("ANNUAL FEE", 100) is Kind.FEE
    assert classify("OVERSEAS TRANSACTION FEE", 100) is Kind.FEE
    assert classify("PROMOTION CREDIT", -100) is Kind.OTHER
    assert classify("SYNTH SHOP * ABC", -100) is Kind.REFUND  # unknown credit
    assert classify("SYNTH SHOP * ABC", 100) is Kind.PURCHASE
    assert classify("PAYMENT TO A SHOP", 100) is Kind.PURCHASE  # sign must agree with the rule


def test_period_is_read_from_the_summary():
    stmt = AnzParser().parse([summary_page()])
    assert (stmt.period_start, stmt.period_end) == (date(2025, 12, 4), date(2026, 1, 3))
    assert stmt.card_last4 == "6666"
