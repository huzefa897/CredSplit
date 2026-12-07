"""Dividing an amount by shares. Integer cents only, no float anywhere.

Each holder gets `amount x shares / total shares` rounded down in whole cents; the cents left
over go one each to the first holders, in the order given (the statement's participant order).
The sign flows through, so a refund divides exactly as its purchase did (S3). Phase 05 uses this
same function for the totals, so what Phase 04 previews is what Phase 05 charges (S2).
"""

from collections.abc import Hashable, Iterable

MAX_TOTAL_SHARES = 100


def split_cents[K: Hashable](amount_cents: int, shares: Iterable[tuple[K, int]]) -> dict[K, int]:
    """{holder: cents}, in the order given; the cents always add up to `amount_cents`."""
    if isinstance(amount_cents, bool) or not isinstance(amount_cents, int):
        raise TypeError("Money is integer cents.")
    held = list(shares)
    if not held:
        raise ValueError("Someone must hold a share.")
    for _, count in held:
        if isinstance(count, bool) or not isinstance(count, int) or count < 1:
            raise ValueError("Shares are whole numbers of at least 1.")
    total = sum(count for _, count in held)
    if total > MAX_TOTAL_SHARES:
        raise ValueError(f"At most {MAX_TOTAL_SHARES} shares in all.")
    sign = -1 if amount_cents < 0 else 1
    magnitude = abs(amount_cents)
    parts = [magnitude * count // total for _, count in held]
    leftover = magnitude - sum(parts)  # fewer cents than holders: each floor loses under one
    for i in range(leftover):
        parts[i] += 1
    return {holder: sign * part for (holder, _), part in zip(held, parts, strict=True)}
