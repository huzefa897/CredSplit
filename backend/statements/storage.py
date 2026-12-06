"""Private file storage for statement PDFs.

A statement PDF is the user's own financial record. It is stored under a random name in
PRIVATE_MEDIA_ROOT, which is outside the web root and has no URL: the only way to read it is the
statements API, which checks who is asking."""

from __future__ import annotations

import os

from django.conf import settings
from django.core.files.storage import FileSystemStorage


class PrivateStorage(FileSystemStorage):
    """Files under PRIVATE_MEDIA_ROOT, read from settings each time (so tests can move it), and
    never given a public URL."""

    @property
    def base_location(self):
        return str(settings.PRIVATE_MEDIA_ROOT)

    @property
    def location(self):
        return os.path.abspath(self.base_location)

    def url(self, name):
        raise ValueError("Statement PDFs have no URL: they are served only by the statements API.")


private_storage = PrivateStorage()
