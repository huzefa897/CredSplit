"""Data model. All money is integer cents.

Sign convention: positive increases the balance owed (purchase, fee, interest);
negative decreases it (payment, refund, other credits). Rows are never deduplicated.
"""

from __future__ import annotations

from dataclasses import dataclass, field, fields, is_dataclass
from datetime import date
from enum import Enum, StrEnum

UNPARSED = "UNPARSED: "  # skipped-line reason prefix: looked like a row but could not be parsed


class Kind(StrEnum):
    PURCHASE = "purchase"
    REFUND = "refund"
    PAYMENT = "payment"
    FEE = "fee"
    INTEREST = "interest"
    OTHER = "other"


def to_jsonable(obj: object) -> object:
    """Plain JSON values for a dataclass tree: dates as ISO strings, enums as their values."""
    if is_dataclass(obj) and not isinstance(obj, type):
        return {f.name: to_jsonable(getattr(obj, f.name)) for f in fields(obj)}
    if isinstance(obj, Enum):
        return obj.value
    if isinstance(obj, date):
        return obj.isoformat()
    if isinstance(obj, dict):
        return {k: to_jsonable(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [to_jsonable(v) for v in obj]
    return obj


def require_cents(value: object, name: str) -> None:
    """Money must be a plain int (not float, not bool, not Decimal)."""
    if type(value) is not int:
        raise TypeError(f"{name} must be int cents, got {type(value).__name__}")


@dataclass(frozen=True)
class Transaction:
    date: date  # date processed: what the balance chain and statement period use
    description_raw: str
    amount_cents: int
    kind: Kind
    page: int
    line_index: int
    source_text: str  # exact text of the row (continuation lines joined with "\n")
    balance_cents: int | None = None
    cardholder: str | None = None  # not on the statement; only card_last4 is
    transaction_date: date | None = None  # "date of transaction" column
    card_last4: str | None = None  # "card used" column
    kind_needs_review: bool = False  # the kind came from the fallback: a person should confirm it

    def __post_init__(self) -> None:
        require_cents(self.amount_cents, "amount_cents")
        if self.balance_cents is not None:
            require_cents(self.balance_cents, "balance_cents")

    def comparison_key(self) -> tuple:
        """Everything that says what the row is, nothing about where it was found in the file."""
        return (
            self.date,
            self.transaction_date,
            self.card_last4,
            self.description_raw,
            self.amount_cents,
            self.balance_cents,
            self.kind,
        )


@dataclass(frozen=True)
class SkippedLine:
    page: int
    line_index: int
    text: str
    reason: str


@dataclass(frozen=True)
class UnmatchedLine:
    """A line of the PDF's own text that starts like a row but that no row accounts for."""

    page: int
    line_index: int  # index into that page's plain text lines
    text: str


@dataclass
class Statement:
    issuer: str
    card_last4: str | None
    period_start: date
    period_end: date
    opening_balance_cents: int | None
    closing_balance_cents: int | None
    declared_totals: dict[str, int] = field(default_factory=dict)
    transactions: list[Transaction] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    skipped: list[SkippedLine] = field(default_factory=list)

    def __post_init__(self) -> None:
        for name in ("opening_balance_cents", "closing_balance_cents"):
            if getattr(self, name) is not None:
                require_cents(getattr(self, name), name)
        for key, value in self.declared_totals.items():
            require_cents(value, f"declared_totals[{key}]")

    def as_dict(self) -> dict:
        """The statement as plain JSON values (it contains descriptions: private data)."""
        return to_jsonable(self)  # type: ignore[return-value]
