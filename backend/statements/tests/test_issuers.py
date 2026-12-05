"""The issuer is where the checks get their layout facts."""

import dataclasses

import pytest

from statements.extraction.anz import AnzParser
from statements.extraction.issuers import ISSUERS, UnknownIssuerError, get_issuer
from statements.extraction.reconcile import reconcile
from statements.services import parse_pdf


def test_anz_is_registered_under_its_own_label():
    assert get_issuer("ANZ") is ISSUERS["ANZ"]
    assert isinstance(get_issuer("ANZ"), AnzParser)


def test_an_unregistered_issuer_is_a_clear_error_not_a_key_error(parsed):
    stmt, raw = parsed
    with pytest.raises(UnknownIssuerError, match="'OTHER'.*ANZ"):
        reconcile(dataclasses.replace(stmt, issuer="OTHER"), raw)
    with pytest.raises(UnknownIssuerError):
        parse_pdf("unused.pdf", issuer="OTHER")


def test_the_checks_pin_the_anz_date_format_themselves():
    pattern = AnzParser.dated_line
    assert pattern.match("05/03/2024 06/03/2024 SHOP 10.00")
    assert not pattern.match("5/3/24 SHOP 10.00")
    assert not pattern.match("Page 1 05/03/2024")
