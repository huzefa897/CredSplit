"""Test data for people. Plain functions, one per model: each makes a valid record with
defaults a test can override by keyword, and saves it through the model's own manager.
Other apps import these (from accounts.tests.factories import make_user) and keep their own
make_<model>() functions in <app>/tests/factories.py."""

from itertools import count

from django.contrib.auth import get_user_model

_serial = count(1)


def make_user(username: str | None = None, **fields):
    """An app user linked to a Google sign-in (firebase_uid) with an email, so the API accepts
    them. Pass firebase_uid=None or email="" for someone who can't sign in yet."""
    n = next(_serial)
    username = username or f"user-{n}"
    fields.setdefault("firebase_uid", f"uid-{username}")
    fields.setdefault("email", f"{username}@example.com")
    return get_user_model().objects.create_user(username=username, **fields)


def make_admin(username: str = "admin", password: str = "pass", **fields):
    """A Django admin superuser (password login, no app sign-in)."""
    return get_user_model().objects.create_superuser(username=username, password=password, **fields)
