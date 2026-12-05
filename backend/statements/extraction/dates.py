"""Date parsing with year inference from the statement period (handles Dec -> Jan)."""

from __future__ import annotations

import re
from datetime import date, timedelta

DATE_TOKEN = re.compile(r"^(\d{1,2})/(\d{1,2})(?:/(\d{4}|\d{2}))?$")
# A transaction can be dated a few days before the period starts (it is processed later).
EARLY_SLACK = timedelta(days=62)


def infer_year(day: int, month: int, period_start: date, period_end: date) -> date:
    """Pick the year that puts day/month inside the period (allowing early transaction dates)."""
    for year in (period_end.year, period_start.year, period_end.year - 1):
        try:
            candidate = date(year, month, day)
        except ValueError:
            continue
        if period_start - EARLY_SLACK <= candidate <= period_end:
            return candidate
    raise ValueError(f"{day:02d}/{month:02d} does not fit the statement period")


def parse_date(token: str, period: tuple[date, date] | None = None) -> date:
    """dd/mm/yyyy, dd/mm/yy, or dd/mm (needs the period to infer the year)."""
    m = DATE_TOKEN.match(token.strip())
    if not m:
        raise ValueError("not a dd/mm[/yy[yy]] date")
    day, month, year = int(m.group(1)), int(m.group(2)), m.group(3)
    if year is None:
        if period is None:
            raise ValueError("date has no year and no statement period was given")
        return infer_year(day, month, *period)
    return date(int(year) + (2000 if len(year) == 2 else 0), month, day)
