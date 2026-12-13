"""The share split (S2, S3): integer-only, and always adds back to the amount."""

import random

import pytest

from assignments.split import MAX_TOTAL_SHARES, split_cents


def test_the_dinner_example():
    # $140.00 dinner: A holds 9 shares, B holds 1.
    assert split_cents(14000, [("a", 9), ("b", 1)]) == {"a": 12600, "b": 1400}


def test_one_holder_gets_everything():
    assert split_cents(-1234, [("a", 1)]) == {"a": -1234}


def test_remainder_cents_go_one_each_in_the_given_order():
    # 100 cents over three equal shares: 33 each and one left over for the first.
    assert split_cents(100, [("a", 1), ("b", 1), ("c", 1)]) == {"a": 34, "b": 33, "c": 33}
    assert split_cents(101, [("a", 1), ("b", 1), ("c", 1)]) == {"a": 34, "b": 34, "c": 33}


def test_negative_amounts_use_the_same_split_with_the_sign_flowing_through():
    assert split_cents(-100, [("a", 1), ("b", 1), ("c", 1)]) == {"a": -34, "b": -33, "c": -33}


def test_zero_amount_is_zero_for_everyone():
    assert split_cents(0, [("a", 2), ("b", 3)]) == {"a": 0, "b": 0}


@pytest.mark.parametrize(
    "shares",
    [[], [("a", 0)], [("a", -1)], [("a", 1.5)], [("a", True)], [("a", MAX_TOTAL_SHARES + 1)]],
)
def test_bad_shares_are_refused(shares):
    with pytest.raises(ValueError):
        split_cents(100, shares)


def test_float_money_is_refused():
    with pytest.raises(TypeError):
        split_cents(10.5, [("a", 1)])


def test_the_parts_always_add_back_to_the_amount():
    rng = random.Random(4)  # fixed seed: the same cases every run
    for _ in range(3000):
        holders = rng.randint(1, 12)
        total = rng.randint(holders, MAX_TOTAL_SHARES)
        # Cut `total` shares into `holders` positive parts.
        cuts = sorted(rng.sample(range(1, total), holders - 1)) if holders > 1 else []
        parts = [b - a for a, b in zip([0, *cuts], [*cuts, total], strict=True)]
        amount = rng.choice([0, 1, -1, rng.randint(-10_000_000, 10_000_000)])
        result = split_cents(amount, [(i, p) for i, p in enumerate(parts)])
        assert sum(result.values()) == amount
        assert all(isinstance(v, int) for v in result.values())
        assert all(v == 0 or (v < 0) == (amount < 0) for v in result.values())


def test_every_total_from_1_to_100_shares_adds_up():
    for total in range(1, MAX_TOTAL_SHARES + 1):
        for amount in (-99_999, -1, 1, 7, 100, 123_457):
            result = split_cents(amount, [("a", 1), ("b", total - 1)] if total > 1 else [("a", 1)])
            assert sum(result.values()) == amount
