from django.contrib.auth.models import AbstractUser
from django.db import models
from django.db.models import Q
from django.db.models.functions import Lower


def normalize_email(value: str) -> str:
    """Emails are compared ignoring case (Google's are case-insensitive), so store them
    lowercased and trimmed."""
    return (value or "").strip().lower()


class User(AbstractUser):
    """A person. Admin portal access (is_staff/is_superuser, password login) and app
    sign-in (Google, through Firebase) are separate permissions on the same person. What a
    person may do in the app belongs to the project's own models, not to this one or to Groups.

    App sign-in is invite-only: an admin adds the person with their Google email, and
    their first Google sign-in with that verified email links its Firebase identity
    (firebase_uid) to them (accounts/services.py). Any other Google account is refused
    and creates nothing.
    """

    # Null, not blank, so several admins can exist without breaking uniqueness.
    firebase_uid = models.CharField(
        max_length=128,
        unique=True,
        null=True,
        blank=True,
        editable=False,
        verbose_name="Firebase UID",
    )

    email = models.EmailField(
        "Google email",
        blank=True,
        help_text="The Google account this person signs in to the app with.",
    )

    # One field rather than first/last name, which fit many names poorly. Optional:
    # it only helps admins recognise people.
    name = models.CharField(max_length=150, blank=True)

    class Meta(AbstractUser.Meta):
        verbose_name = "person"
        verbose_name_plural = "people"
        constraints = [
            models.UniqueConstraint(
                Lower("email"),
                condition=~Q(email=""),
                name="unique_user_email",
                violation_error_message="Another person already has this email.",
            ),
        ]

    def clean_fields(self, exclude=None):
        # Before field validation, so the tidied values are what's checked.
        self.name = " ".join(self.name.split())
        self.email = normalize_email(self.email)
        super().clean_fields(exclude=exclude)

    @property
    def display_name(self) -> str:
        """The name, else the email, else the username."""
        return self.name.strip() or self.email or self.username

    def __str__(self):
        return self.display_name


class AdminLoginAttempts(models.Model):
    """Admin login attempts in the current window for one key (a hash of an address, or of an
    address and username): config/middleware.py AdminLoginThrottleMiddleware. Kept in
    PostgreSQL and counted under a row lock, so every process shares one exact count."""

    key = models.CharField(max_length=64, primary_key=True)
    attempts = models.PositiveIntegerField(default=0)
    window_ends = models.DateTimeField(db_index=True)

    class Meta:
        verbose_name_plural = "admin login attempts"

    def __str__(self):
        return self.key
