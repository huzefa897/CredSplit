"""Money parsing: original string -> signed integer cents, via Decimal. No float anywhere."""

from __future__ import annotations

import re
from decimal import Decimal

_NUMBER = re.compile(r"^(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?$")


def parse_money(text: str) -> int:
    """Parse '$1,234.56', '$10.00CR', '$10.00C R', '(5.00)', '-$5.00', '5.00-' into signed cents.

    CR, parentheses and minus signs mean a credit (negative). DR means a debit (positive).
    More than one sign marker, more than 2 decimals or bad thousands separators raise ValueError.
    """
    if not isinstance(text, str):
        raise TypeError("parse_money takes the original string, never a number")
    s = re.sub(r"\s+", "", text)
    signs: list[int] = []
    for suffix, sign in (("CR", -1), ("DR", 1)):
        if s.upper().endswith(suffix):
            s, signs = s[:-2], signs + [sign]
            break
    if s.startswith("(") and s.endswith(")"):
        s, signs = s[1:-1], signs + [-1]
    if s.endswith("-"):
        s, signs = s[:-1], signs + [-1]
    if s.startswith("-"):
        s, signs = s[1:], signs + [-1]
    s = s.removeprefix("$")
    if s.startswith("-"):
        s, signs = s[1:], signs + [-1]
    if len(signs) > 1:
        raise ValueError("conflicting sign markers in amount")
    if not _NUMBER.match(s):
        raise ValueError("not a money amount (bad digits, separators or more than 2 decimals)")
    cents = Decimal(s.replace(",", "")) * 100
    if cents != cents.to_integral_value():
        raise ValueError("amount has sub-cent precision")
    return int(cents) * (signs[0] if signs else 1)
