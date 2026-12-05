"""Issuers: what the parser and the checks must know about one statement layout.

An issuer parses its own layout and states the two facts the independent checks need, so the
checks never carry layout knowledge of their own. Adding an issuer means one class here.
"""

from __future__ import annotations

import re
from typing import Protocol

from .anz import AnzParser
from .extract import Word
from .model import Statement


class Issuer(Protocol):
    issuer: str  # the label stored in Statement.issuer
    dated_line: re.Pattern[str]  # a plain-text line that starts a transaction row
    required_totals: tuple[str, ...]  # summary totals this issuer prints; each must be read

    def parse(self, pages: list[list[Word]]) -> Statement: ...


ISSUERS: dict[str, Issuer] = {AnzParser.issuer: AnzParser()}


class UnknownIssuerError(ValueError):
    """No parser is registered for this issuer."""


def get_issuer(name: str) -> Issuer:
    try:
        return ISSUERS[name]
    except KeyError:
        raise UnknownIssuerError(f"unknown issuer {name!r}; known: {sorted(ISSUERS)}") from None
