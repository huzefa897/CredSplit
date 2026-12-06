"""Transaction kind rules: one small table of (description regex, required sign, kind).

First match wins."""

from __future__ import annotations

import re

from .model import Kind

CREDIT, DEBIT = -1, 1

RULES: list[tuple[re.Pattern[str], int, Kind]] = [
    (re.compile(r"^PAYMENT\b"), CREDIT, Kind.PAYMENT),
    (re.compile(r"^(PURCHASE |CASH ADVANCE )?INTEREST\b"), DEBIT, Kind.INTEREST),
    (
        re.compile(
            r"\b(ANNUAL|LATE PAYMENT|(OVERSEAS|INTERNATIONAL)( TRANSACTION)?"
            r"|CASH ADVANCE|SERVICE|CARD|ACCOUNT) FEE\b"
        ),
        DEBIT,
        Kind.FEE,
    ),
    (re.compile(r"\b(PROMOTION|PROMO|BONUS)\b"), CREDIT, Kind.OTHER),
    (re.compile(r"\b(REFUND|REVERSAL|CREDIT ADJ\w*)\b"), CREDIT, Kind.REFUND),
]


def classify_with_confidence(description: str, amount_cents: int) -> tuple[Kind, bool]:
    """The kind, and whether it is a guess that a person should confirm (kind review).

    A debit that matches no rule is a purchase: that is the ordinary case, not a guess. A credit
    that matches no rule could be a refund, a payment or a bank credit, so its kind is a guess."""
    sign = CREDIT if amount_cents < 0 else DEBIT
    text = re.sub(r"\s+", " ", description.upper()).strip()
    for pattern, required_sign, kind in RULES:
        if required_sign == sign and pattern.search(text):
            return kind, False
    return (Kind.REFUND, True) if sign == CREDIT else (Kind.PURCHASE, False)


def classify(description: str, amount_cents: int) -> Kind:
    return classify_with_confidence(description, amount_cents)[0]
