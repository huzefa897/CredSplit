"""Mutation tests: damage a correct statement in one way and reconciliation MUST fail.

A mutation that passes is a validation gap. These run over every row index.
"""

import dataclasses

import pytest

from statements.extraction.reconcile import reconcile

from .synthetic import default_rows


def n_rows():
    return len(default_rows())


def clone(stmt, txns):
    return dataclasses.replace(stmt, transactions=txns)


def last_digit_changed(cents):
    s = str(abs(cents))
    new = int(s[:-1] + str((int(s[-1]) + 1) % 10))
    return new if cents > 0 else -new


def shifted_decimal(cents):
    return cents * 10  # $18.90 -> $189.00


MUTATIONS = {
    "digit": lambda txns, i: [
        *txns[:i],
        dataclasses.replace(txns[i], amount_cents=last_digit_changed(txns[i].amount_cents)),
        *txns[i + 1 :],
    ],
    "decimal_shift": lambda txns, i: [
        *txns[:i],
        dataclasses.replace(txns[i], amount_cents=shifted_decimal(txns[i].amount_cents)),
        *txns[i + 1 :],
    ],
    "drop": lambda txns, i: [*txns[:i], *txns[i + 1 :]],
    "duplicate": lambda txns, i: [*txns[: i + 1], txns[i], *txns[i + 1 :]],
    "swap_next": lambda txns, i: [*txns[:i], txns[i + 1], txns[i], *txns[i + 2 :]],
    "sign_flip": lambda txns, i: [
        *txns[:i],
        dataclasses.replace(txns[i], amount_cents=-txns[i].amount_cents),
        *txns[i + 1 :],
    ],
    "description": lambda txns, i: [
        *txns[:i],
        dataclasses.replace(txns[i], description_raw=txns[i].description_raw + " X"),
        *txns[i + 1 :],
    ],
    "date": lambda txns, i: [
        *txns[:i],
        dataclasses.replace(txns[i], date=txns[i].date.replace(day=txns[i].date.day % 28 + 1)),
        *txns[i + 1 :],
    ],
}


@pytest.mark.parametrize("name", sorted(MUTATIONS))
def test_every_mutation_of_every_row_is_caught(parsed, name):
    stmt, raw = parsed
    count = n_rows() - (1 if name == "swap_next" else 0)
    assert len(stmt.transactions) == n_rows()
    survivors = []
    for i in range(count):
        report = reconcile(clone(stmt, MUTATIONS[name](stmt.transactions, i)), raw)
        if report.passed:
            survivors.append(i)
    assert not survivors, (
        f"validation gap: mutation '{name}' passed reconciliation at rows {survivors}"
    )


@pytest.mark.parametrize("name", ["digit", "decimal_shift", "sign_flip"])
def test_balance_chain_pinpoints_the_wrong_amount(parsed, name):
    stmt, raw = parsed
    for i in range(n_rows()):
        report = reconcile(clone(stmt, MUTATIONS[name](stmt.transactions, i)), raw)
        chain = next(c for c in report.checks if c.name == "balance_chain")
        assert chain.rows == [i], (name, i, chain.rows)


def test_drop_is_pinpointed_at_the_row_after_the_gap(parsed):
    stmt, raw = parsed
    for i in range(n_rows() - 1):
        report = reconcile(clone(stmt, MUTATIONS["drop"](stmt.transactions, i)), raw)
        chain = next(c for c in report.checks if c.name == "balance_chain")
        assert chain.rows == [i], (
            i,
            chain.rows,
        )  # the row that now follows the gap sits at index i


def test_dropped_row_also_fails_coverage_and_arithmetic(parsed):
    stmt, raw = parsed
    report = reconcile(clone(stmt, MUTATIONS["drop"](stmt.transactions, 3)), raw)
    assert {"coverage", "statement_arithmetic", "declared_totals", "balance_chain"} <= set(
        report.failed()
    )


def test_dropping_one_of_two_identical_rows_is_caught(parsed):
    stmt, raw = parsed
    twin = next(
        i
        for i in range(n_rows() - 1)
        if stmt.transactions[i].description_raw == stmt.transactions[i + 1].description_raw
        and stmt.transactions[i].amount_cents == stmt.transactions[i + 1].amount_cents
        and stmt.transactions[i].date == stmt.transactions[i + 1].date
    )
    assert not reconcile(clone(stmt, MUTATIONS["drop"](stmt.transactions, twin)), raw).passed
