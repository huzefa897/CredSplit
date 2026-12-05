# Backend

Django + Django REST Framework + PostgreSQL, run with [pipenv](https://pipenv.pypa.io/) on Python
3.13.

## First run

Start PostgreSQL (from the repository root, `docker compose up -d --wait db`, host port 5434), or
point `POSTGRES_*` at any PostgreSQL 17. Then, from `backend/`:

```bash
cp .env.example .env          # set DJANGO_SECRET_KEY (command is in the file) and FIREBASE_PROJECT_ID
pipenv install --dev
pipenv run migrate
pipenv run createsuperuser
pipenv run start
```

- Health: http://127.0.0.1:8000/api/v1/health/ → `{"status": "ok"}` (the app responds)
- Ready: http://127.0.0.1:8000/api/v1/ready/ → `{"status": "ok"}` (it also reaches the database)
- Admin: http://127.0.0.1:8000/admin/

## Scripts

| Command                      | Runs                                                             |
| ---------------------------- | ---------------------------------------------------------------- |
| `pipenv run start`           | `manage.py runserver`                                            |
| `pipenv run makemigrate`     | `manage.py makemigrations` (alias: `makemigrations`)             |
| `pipenv run migrate`         | `manage.py migrate`                                              |
| `pipenv run createsuperuser` | `manage.py createsuperuser`                                      |
| `pipenv run check`           | `manage.py check`                                                |
| `pipenv run test`            | `pytest` (needs the database; creates a throwaway test database) |
| `pipenv run lint`            | `ruff check .` (`ruff check --fix .` to fix)                     |
| `pipenv run format`          | `ruff format .` (`pipenv run format:check` to check only)        |
| `pipenv run dbcheck`         | Connects to the database and prints `postgresql`                 |

Before calling backend work done:
`pipenv run lint && pipenv run format:check && pipenv run check && pipenv run python manage.py makemigrations --check --dry-run && pipenv run test`.

In Docker instead (`docker compose --profile app up` from the root), run these as
`docker compose --profile app exec backend <command>`, e.g. `... exec backend pytest`.

The conventions (API, errors, pagination, sign-in, security) are in [docs/backend.md](../docs/backend.md),
[docs/auth-and-access.md](../docs/auth-and-access.md) and [docs/security.md](../docs/security.md).

## Layout

- `config/`: settings (every value from the environment, listed in `.env.example`), URLs, the
  health and readiness views, rate limiting (`throttling.py`), middleware (no-store API
  responses, admin login throttle), default pagination (`pagination.py`) and the container's
  health check command (`healthcheck.py`).
- `accounts/`: the user model (`accounts.User`), Firebase sign-in (`authentication.py`,
  `firebase.py`, the only module that imports `firebase_admin`), invite-only linking
  (`services.py`), dev login, the `/api/v1/me/` endpoint and the People admin.
- `conftest.py`: pytest setup and shared fixtures; `accounts/tests/factories.py`: test data.

## API conventions

- Everything is under `/api/v1/`. JSON is camelCase, with explicit serializer fields: never
  expose whole models.
- Endpoints require a signed-in user by default. A public one opts out with
  `@permission_classes([AllowAny])` and `@authentication_classes([])`.
- Lists are paginated: `{count, next, previous, results}`, `?page=N`, 20 per page
  (`config/pagination.py`). A view sets `pagination_class = None` to return everything, or a
  subclass with its own `page_size`.
- Errors use DRF's own bodies: `{"detail": "..."}` or, for validation, `{"field": ["message"]}`.
  When the client must tell one refusal from another, add a machine-readable `code`
  (`{"detail": "...", "code": "not_registered"}`), as `accounts.authentication.NotRegistered` does.
- Every API request is rate limited (429 with `Retry-After`), and every `/api/` response carries
  `Cache-Control: no-store, private`.

## Sign-in

Requests send `Authorization: Bearer <Firebase ID token>`. `FirebaseAuthentication` verifies it
(with revocation checks) and finds the person by their Firebase UID. Sign-in is invite-only: an
admin adds a person with their Google email (Admin → People), and their first Google sign-in
with that verified email links the identity. Anyone else gets 403 `not_registered` and nothing
is created. An invalid or expired token is 401; Firebase being unreachable is 503.

With `DJANGO_ENV=dev`, `Authorization: Dev <email>` signs in as an existing person without
Google, but only from loopback and only with `DJANGO_DEBUG=True`.

## Tests

pytest with pytest-django. `TestCase` classes and plain `def test_...` functions both work. Tests
live in `tests.py` or a `tests/` package per app. Shared fixtures (`api_client`, `user`,
`signed_in_client`) are in `conftest.py`. Make test data with `make_<model>()` functions in
`<app>/tests/factories.py`. Never call live Firebase: mock `verify_firebase_token`.

## Adding a Django app

1. `pipenv run python manage.py startapp <name>` and add it to `INSTALLED_APPS`.
2. Add it to `.dockerignore` (an allowlist: the image leaves out anything not on it) and to
   `known-first-party` in `pyproject.toml`.
3. Register its routes in `config/urls.py` under `api/v1/`, and add a `tests/` package with
   `factories.py`.
