"""Errors a client can act on: a machine-readable `code`, a person-readable `detail`, and
sometimes the ids it needs (`statementId`). Never statement content: errors reach logs and
error reports (docs/security.md)."""

from rest_framework.exceptions import APIException


class StatementError(APIException):
    default_code = "statement_error"

    def __init__(self, status_code: int, code: str, detail: str, **extra):
        super().__init__(detail=detail, code=code)
        self.status_code = status_code
        self.code = code
        self.extra = extra
        self.detail = {"detail": detail, "code": code, **extra}


def refused(code: str, detail: str, **extra) -> StatementError:
    """400: this file can't be used."""
    return StatementError(400, code, detail, **extra)


def conflict(code: str, detail: str, **extra) -> StatementError:
    """409: the request is fine, but the current state says no."""
    return StatementError(409, code, detail, **extra)
