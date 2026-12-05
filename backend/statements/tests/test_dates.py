from datetime import date

import pytest

from statements.extraction.dates import parse_date

DEC_JAN = (date(2025, 12, 4), date(2026, 1, 3))


def test_full_and_two_digit_years():
    assert parse_date("08/06/2026") == date(2026, 6, 8)
    assert parse_date("04/06/26") == date(2026, 6, 4)


@pytest.mark.parametrize(
    ("token", "expected"),
    [
        ("28/12", date(2025, 12, 28)),  # December part of the period
        ("02/01", date(2026, 1, 2)),  # January part: next year
        ("04/12", date(2025, 12, 4)),
        ("03/01", date(2026, 1, 3)),
        ("02/12", date(2025, 12, 2)),  # transaction dated just before the period starts
    ],
)
def test_year_inference_across_december_january(token, expected):
    assert parse_date(token, DEC_JAN) == expected


def test_year_inference_same_year_period():
    assert parse_date("15/06", (date(2026, 6, 4), date(2026, 7, 5))) == date(2026, 6, 15)


@pytest.mark.parametrize("bad", ["31/02", "15/03", "xx/yy", "1/2/3"])
def test_bad_dates(bad):
    with pytest.raises(ValueError):
        parse_date(bad, DEC_JAN)


def test_no_year_needs_period():
    with pytest.raises(ValueError):
        parse_date("28/12")
