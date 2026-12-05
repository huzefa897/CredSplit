import pytest

from statements.extraction.money import parse_money


@pytest.mark.parametrize(
    ("text", "cents"),
    [
        ("$1,234.56", 123456),
        ("1234.56", 123456),
        ("$0.05", 5),
        ("$18.90", 1890),
        ("$189.00", 18900),  # 18.90 vs 189.00 must stay distinct
        ("12", 1200),
        ("$12.5", 1250),
        ("$10.00CR", -1000),
        ("$10.00 CR", -1000),
        ("$10.00C R", -1000),  # as the PDF splits it in places
        ("$10.00cr", -1000),
        ("(5.00)", -500),
        ("($5.00)", -500),
        ("-$5.00", -500),
        ("$-5.00", -500),
        ("-5.00", -500),
        ("5.00-", -500),
        ("$5.00DR", 500),
        ("$1,000,000.00", 100_000_000),
    ],
)
def test_parse_money(text, cents):
    assert parse_money(text) == cents


@pytest.mark.parametrize(
    "bad",
    [
        "",
        "abc",
        "$",
        "1,23.45",
        "1,2345.00",
        "$1.234",
        "$5.00CR-",
        "(5.00)CR",
        "--5.00",
        "$5.00.00",
    ],
)
def test_parse_money_rejects(bad):
    with pytest.raises(ValueError):
        parse_money(bad)


@pytest.mark.parametrize("bad", [1.5, 100, None])
def test_parse_money_never_takes_numbers(bad):
    with pytest.raises(TypeError):
        parse_money(bad)
