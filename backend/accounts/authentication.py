import ipaddress

from django.conf import settings
from rest_framework import exceptions, status
from rest_framework.authentication import BaseAuthentication, get_authorization_header

from .firebase import FirebaseUnavailableError, InvalidFirebaseTokenError, verify_firebase_token
from .models import User, normalize_email
from .services import NotRegisteredError, get_registered_user


class AuthenticationUnavailable(exceptions.APIException):
    status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    default_detail = "Sign-in could not be verified right now. Try again shortly."
    default_code = "authentication_unavailable"


class NotRegistered(exceptions.APIException):
    """A real Firebase sign-in for a Google account nobody has added. The code lets
    the app tell this apart from other refusals."""

    status_code = status.HTTP_403_FORBIDDEN
    default_detail = {
        "detail": "This Google account isn't registered. Contact an administrator.",
        "code": "not_registered",
    }
    default_code = "not_registered"


def is_loopback_peer(request) -> bool:
    """Whether the TCP connection came from this machine. REMOTE_ADDR is the socket's peer
    address, set by the server, never by a header the caller sends (nothing in this app rewrites
    it from X-Forwarded-For), so a remote client can't fake it the way it can fake Host."""
    try:
        return ipaddress.ip_address(request.META.get("REMOTE_ADDR", "")).is_loopback
    except ValueError:
        return False


class SchemeAuthentication(BaseAuthentication):
    """The steps every `Authorization: <scheme> <credential>` authenticator shares: pick out
    its own scheme (leaving others to a later class), require exactly one credential, turn it
    into a person with `identify`, and refuse anyone inactive. A subclass only says what its
    credential means.
    """

    keyword: bytes
    challenge: str
    malformed_message: str

    def authenticate(self, request):
        header = get_authorization_header(request).split()

        if not header or header[0].lower() != self.keyword:
            # No header, or another scheme: let a later authentication class handle it.
            return None

        self.check_request(request)

        if len(header) != 2:
            raise exceptions.AuthenticationFailed(self.malformed_message)

        user, claims = self.identify(header[1])

        if not user.is_active:
            raise exceptions.AuthenticationFailed("User inactive or deleted.")

        return user, claims

    def check_request(self, request):
        """Refuse a request this scheme must not answer at all, before reading its credential."""

    def identify(self, credential: bytes):
        """The (person, claims) behind the credential. Raise a DRF exception to refuse it."""
        raise NotImplementedError

    def authenticate_header(self, request):
        # Makes DRF answer unauthenticated requests with 401 + WWW-Authenticate.
        return self.challenge


class DevAuthentication(SchemeAuthentication):
    """Local development only: `Authorization: Dev <email>` signs in as the existing, active
    person with that email, with no Google or Firebase. It never creates anyone and grants no
    access by itself: property access still comes from memberships.

    The boundary is the connection, not configuration alone: only a request whose TCP peer is
    loopback (127.0.0.0/8 or ::1) is accepted, so even an instance wrongly started with
    DJANGO_ENV=dev and reachable from outside refuses every remote caller, whatever Host header
    they send, and so does a request through a reverse proxy in another container. The
    authenticator is also only installed with DJANGO_ENV=dev (config/settings.py, which refuses
    to start unless DEBUG is on and the hosts are local) and checks the setting on each request.
    """

    keyword = b"dev"
    challenge = "Dev"
    malformed_message = "Invalid Authorization header. Expected 'Dev <email>'."

    def check_request(self, request):
        if not (settings.DEV_LOGIN and settings.DEBUG):
            raise exceptions.AuthenticationFailed("Dev login is off.")

        if not is_loopback_peer(request):
            raise exceptions.AuthenticationFailed(
                "Dev login only accepts connections from this machine."
            )

    def identify(self, credential):
        email = normalize_email(credential.decode(errors="replace"))
        user = User.objects.filter(email__iexact=email).exclude(email="").first() if email else None
        if user is None:
            raise NotRegistered()

        return user, {"uid": user.firebase_uid or "", "email": user.email, "dev": True}


class FirebaseAuthentication(SchemeAuthentication):
    """Authenticates `Authorization: Bearer <Firebase ID token>`.

    Identity comes only from the verified token, never from the request body.
    """

    keyword = b"bearer"
    challenge = "Bearer"
    malformed_message = "Invalid Authorization header. Expected 'Bearer <token>'."

    def identify(self, credential):
        try:
            token = credential.decode()
        except UnicodeError:
            raise exceptions.AuthenticationFailed("Invalid token.") from None

        try:
            claims = verify_firebase_token(token)
        except InvalidFirebaseTokenError:
            raise exceptions.AuthenticationFailed("Invalid or expired token.") from None
        except FirebaseUnavailableError:
            raise AuthenticationUnavailable() from None

        try:
            return get_registered_user(claims), claims
        except NotRegisteredError:
            raise NotRegistered() from None
