"""Shared pytest setup for every backend test.

Tests run with a dummy cache, so rate limits never carry over from one test to the next (tests
of the limits themselves use a real cache, with override_settings), and with the console log
handlers silenced, so errors that tests cause on purpose don't clutter the output (assertLogs
and caplog still see every record).

Fixtures here are for pytest-style tests; TestCase classes use the factories directly.
"""

import logging

import pytest
from django.test.utils import override_settings
from rest_framework.test import APIClient

from accounts.tests.factories import make_user


@pytest.fixture(autouse=True, scope="session")
def _test_environment():
    dummy_cache = override_settings(
        CACHES={
            alias: {"BACKEND": "django.core.cache.backends.dummy.DummyCache"}
            for alias in ("default", "health")
        },
    )
    dummy_cache.enable()
    for name in ("", "django"):
        for handler in logging.getLogger(name).handlers:
            handler.setLevel(logging.CRITICAL + 1)
    yield
    dummy_cache.disable()


@pytest.fixture
def api_client():
    """A DRF client with nobody signed in."""
    return APIClient()


@pytest.fixture
def user(db):
    """A person who can sign in to the app."""
    return make_user()


@pytest.fixture
def signed_in_client(api_client, user):
    """A DRF client signed in as `user`, skipping Firebase."""
    api_client.force_authenticate(user)
    return api_client


@pytest.fixture(autouse=True)
def _private_media(settings, tmp_path_factory):
    """Statement PDFs go to a throwaway folder, never to the real PRIVATE_MEDIA_ROOT."""
    settings.PRIVATE_MEDIA_ROOT = tmp_path_factory.mktemp("private-media")
