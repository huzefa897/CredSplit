# Backend

Django + DRF + PostgreSQL in `backend/` (setup in [backend/README.md](../backend/README.md)). The frontend calls it for who is signed in (`/me`) and, as a project grows, for everything else. Commands and the done-gate are in `CLAUDE.md`.

## Setup and conventions

- **Settings** come from the environment: the gitignored `backend/.env` in development (loaded by `python-dotenv`), real environment variables elsewhere. Every variable is listed in `backend/.env.example`, marked required or optional; add new ones there and read them in `config/settings.py` with the `env_list`, `env_bool` and `env_int` helpers.
- **Apps:** `config` (project settings and cross-cutting code) and `accounts` (people and sign-in). Add one app per domain area ([adding-a-feature.md](adding-a-feature.md)). A new app must also be added to `INSTALLED_APPS`, to `backend/.dockerignore` (an allowlist: the image leaves out anything not on it) and to `known-first-party` in `backend/pyproject.toml`.
- **Packages:** `pipenv install <name>` (or `--dev`), committing `Pipfile.lock`. CI installs with `--deploy`, which fails if the lock is stale, and audits it with `pip-audit`.
- **Lint and format:** Ruff (`backend/pyproject.toml`: pycodestyle, Pyflakes, isort, bugbear, pyupgrade, Django and simplify rules, 100 columns; migrations excluded).
- **Database:** PostgreSQL 17 only (`django.contrib.postgres` is installed), via `POSTGRES_*`; `POSTGRES_SSLMODE=require` for a database over the internet. Use the ORM; raw SQL only in migrations ([security.md](security.md#8-parameterised-sql)).
- **Migrations:** generated with `pipenv run makemigrate`, reviewed and committed with the model change. CI fails if a model change has no migration. A new database is built from migrations alone (`pipenv run migrate`).
- **Time:** `USE_TZ` is on, so timestamps are stored in UTC. `TIME_ZONE` (`DJANGO_TIME_ZONE`, default `UTC`) is only the server's default; a record that belongs to a place keeps that place's time zone itself.

## API conventions

- **Versioned paths:** everything under `/api/v1/`. Register viewsets on the router in `config/urls.py`, or add `path()`s there for nested resources.
- **JSON is camelCase**, with explicit serializer fields (`phoneNumber = serializers.CharField(source="phone_number")`); never `fields = "__all__"`, never whole models.
- **Authentication is required by default** (`IsAuthenticated` + `FirebaseAuthentication`). A public endpoint opts out explicitly with `@permission_classes([AllowAny])` and `@authentication_classes([])` (only `/health/` and `/ready/` today). CORS is not authentication.
- **Scope every query** to what the signed-in person may see, by filtering the queryset (so others' records 404 and never appear in lists), not by object permissions alone.
- **Pagination:** list endpoints are paginated by default (`config/pagination.py`): `{count, next, previous, results}`, `?page=N`, 20 per page. A view that needs another size sets a subclass with its own `page_size`; one that must return everything (a short, bounded list) sets `pagination_class = None`. Clients can't choose the size.
- **Errors** use DRF's own bodies and status codes:

  | Status | Body                                     | When                                                                |
  | ------ | ---------------------------------------- | ------------------------------------------------------------------- |
  | 400    | `{"field": ["message"]}`                 | Validation failed (nested: `{"parent": {"field": [...]}}`)          |
  | 401    | `{"detail": "..."}` + `WWW-Authenticate` | No token, or an invalid/expired one                                 |
  | 403    | `{"detail": "...", "code": "..."}`       | Signed in but refused (`not_registered`: an unknown Google account) |
  | 404    | `{"detail": "..."}`                      | Not found, or not the person's to see                               |
  | 409    | `{"detail": "...", "code": "...", ...}`  | A conflict the client can act on, with what it needs to know        |
  | 429    | `{"detail": "..."}` + `Retry-After`      | Rate limited; nothing was done                                      |
  | 503    | `{"detail": "..."}`                      | A dependency is down (e.g. Firebase can't verify the token)         |

  When the client must tell one refusal from another, give the exception a machine-readable `code` in its body, as `accounts.authentication.NotRegistered` does; the app reads it as `ApiError.code`. There is no custom exception handler: keep to these shapes.

- **Writes:** validate in the serializer and the model; calculate anything derived on the server; never trust totals, permissions or ids from the request.

## Health and caching

- `/api/v1/health/` says the app responds; `/api/v1/ready/` also checks the database (503 `{"status": "unavailable"}`, nothing more, when it can't). Both are public, answer `GET` and `HEAD`, and have their own per-address limit counted in memory, so uptime monitors never load the database ([security.md](security.md#12-rate-limit-all-requests)).
- The production image's `HEALTHCHECK` runs `python -m config.healthcheck`, which calls `/ready/` inside the container.
- Every `/api/` response carries `Cache-Control: no-store, private`.

## Production image

`backend/Dockerfile`: Python 3.13 slim, packages installed hash-checked from `Pipfile.lock` into a virtualenv, run as a non-root user with Gunicorn on port 8000 (`WEB_CONCURRENCY` workers), admin's static files collected at build time and served by WhiteNoise. Settings come from the environment at run time; nothing secret is in the image. Run `python manage.py migrate` once per release (compose's development container migrates on start; production shouldn't). The `DEV_PACKAGES=true` build arg (used only by `compose.yaml`) adds pytest and Ruff.

## Talking to it from the app

In development `/api` is proxied to Django on `127.0.0.1:8000` (`vite.config.ts`; `API_PROXY_TARGET` overrides it, as compose does), so the app calls its own origin and needs no CORS setup; `VITE_API_BASE_URL` points it at another origin, which must then be in `CORS_ALLOWED_ORIGINS`. All calls go through `shared/services/api.ts` (Axios, 15-second timeout): a request interceptor attaches `Authorization` from `authService.getAuthorization()` (the Firebase ID token, which Firebase caches and refreshes; never store it). `toApiError` turns failures into `ApiError` (`shared/services/apiError.ts`): a 400 is `'invalid-request'` with `fieldErrors` (first message per field, nested ones as `parent.field`), a 409 is `'conflict'` with the body in `details`, a 429 is `'rate-limited'` (shown as `RATE_LIMITED_MESSAGE`). A response interceptor remembers a 429's `Retry-After` (`shared/services/rateLimit.ts`), and automatic retries (`useAutoRetry`) wait until it has passed; the user's own Retry is never held back. A service is one line over `apiGet(path, parse)` (`shared/services/api.ts`), which turns every failure into an `ApiError` and runs the parser, which validates the response's shape (`parseMe` in `features/auth/services/me.service.ts`) and throws `'invalid-response'` rather than pass on something malformed. `apiErrorMessage` (`shared/services/apiError.ts`) words a failure for the person, by kind; a request overrides only the kinds it words differently.
