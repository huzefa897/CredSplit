# CredSplit

CredSplit splits credit card expenses. The first milestone is the foundation: turn a credit card
statement PDF (ANZ, AUD) into structured transactions and **prove they are right** with five
independent reconciliation checks, before anything is built on top of them. It is a
**Vue 3 + TypeScript + Vite** frontend and a **Django REST Framework + PostgreSQL** backend in one
repository, with **Google sign-in through Firebase**, started from the Mono-Repo-Skeleton template.

Today the statement extraction lives in the backend (`backend/statements/`, run from the command
line: [docs/statements.md](docs/statements.md)); the screens are still the template's sign-in and
home page.

| Part           | Stack                                                                                  |
| -------------- | -------------------------------------------------------------------------------------- |
| Frontend       | Vue 3, Vite, TypeScript, Vue Router, Pinia, Tailwind CSS v4, shadcn-vue, Axios         |
| Backend        | Django, Django REST Framework, PostgreSQL 17, pipenv, Gunicorn                         |
| Sign-in        | Firebase Authentication (Google), verified by the backend; invite-only                 |
| Quality        | Vitest, ESLint + oxlint, Prettier, vue-tsc; pytest + pytest-django, Ruff; pre-commit   |
| Infrastructure | Docker Compose for development, a production backend image, GitHub Actions, Dependabot |

Template setup steps (rename, Firebase, `prod`): [docs/using-the-template.md](docs/using-the-template.md).

## Repository layout

```
src/                 Vue app: views, components, stores, services, types, utils, layouts, router
backend/             Django project: config/ (settings, URLs, middleware), accounts/ (people, sign-in),
                     statements/ (PDF extraction and reconciliation)
docs/                How each part works: start with architecture.md
scripts/             CI helpers (merge-conflict dry runs, no dev login in builds)
.github/             CI, release PR workflow, Dependabot
compose.yaml         Local PostgreSQL, or the whole stack in Docker
CLAUDE.md            Instructions for coding agents (AGENTS.md points to it)
```

## Prerequisites

- Node.js 22.18+ or 24 (`.tool-versions`) and pnpm: `corepack enable` installs the version
  `package.json` pins (`packageManager`)
- Python 3.13 and [pipenv](https://pipenv.pypa.io/) (or only Docker: see "Everything in Docker")
- Docker with Compose
- A Firebase project with Google sign-in enabled (Firebase console → Authentication → Sign-in
  method → Google), and a web app registered in it, with `localhost` added under Authentication →
  Settings → Authorized domains (new projects no longer include it). For local development
  without Google, see "Dev login" below.

## Run it locally

**1. Database** (PostgreSQL 17 on host port 5434):

```bash
docker compose up -d --wait db
```

**2. Backend**, from `backend/`:

```bash
cp .env.example .env          # set DJANGO_SECRET_KEY (the command is in the file) and the FIREBASE_* values
pipenv install --dev
pipenv run migrate
pipenv run createsuperuser    # an admin for http://127.0.0.1:8000/admin/
pipenv run start              # http://127.0.0.1:8000/api/v1/health/ → {"status": "ok"}
```

**3. Frontend**, from the repository root:

```bash
cp .env.example .env.local    # set the VITE_FIREBASE_* values from your Firebase web app
pnpm install
pnpm nx run web:serve         # http://localhost:5173
```

**4. Let yourself in.** Sign-in is invite-only: in Django admin → **People** → **Add person**, enter
your Google email. Then sign in at http://localhost:5173 with that Google account. The home page
shows what the backend knows about you (`GET /api/v1/me/`).

### Dev login (no Google)

For local work without Firebase: set `DJANGO_ENV=dev` in `backend/.env` and
`VITE_DEV_LOGIN_EMAIL=<a person's email>` in `.env.local`, restart both, and use **Dev sign-in**
on the login page. It only works from this machine and never in a production build
([docs/auth-and-access.md](docs/auth-and-access.md#dev-login-local-development-only)).

### Everything in Docker

```bash
cp backend/.env.example backend/.env    # set DJANGO_SECRET_KEY and the Firebase key's fields
docker compose --profile app up         # app: http://localhost:5173, Django: http://localhost:8000
```

Django and Vite reload on changes. Run backend commands inside it, e.g.
`docker compose --profile app exec backend pytest` or `... exec backend python manage.py createsuperuser`.
Dev login doesn't work here (the Vite container isn't on loopback); use Google sign-in.

## Environment

| File                   | For                     | Notes                                                                                                                                                                                 |
| ---------------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `backend/.env`         | Django                  | Copy `backend/.env.example`. Required: `DJANGO_SECRET_KEY`, `POSTGRES_*`, `FIREBASE_PROJECT_ID` and the service-account key. The rest is optional (security, rate limits, time zone). |
| `.env.local` or `.env` | Vite and Docker Compose | Copy `.env.example`. `VITE_FIREBASE_*` for sign-in. Every `VITE_*` value is **public** (it's in the browser bundle). Optional `COMPOSE_*` values rename the database and project.     |

Both example files mark each variable as required or optional. Never commit a `.env` file.

## Everyday commands

| Frontend (root)                         | Backend (`backend/`)                           |
| --------------------------------------- | ---------------------------------------------- |
| `pnpm nx run web:serve` (or `pnpm dev`) | `pipenv run start`                             |
| `pnpm test`                             | `pipenv run test`                              |
| `pnpm lint`                             | `pipenv run lint`                              |
| `pnpm format`                           | `pipenv run format`                            |
| `pnpm build` (type-checks)              | `pipenv run makemigrate`, `pipenv run migrate` |

The frontend is the Nx project `web`: every `package.json` script is also a target
(`pnpm nx run web:test`), and `pnpm nx run-many -t format:check lint:check test build` runs the
checks, caching all but the build (it depends on the gitignored `.env` files).

Before pushing, the full checks are in [CLAUDE.md](CLAUDE.md#commands) ("Definition of done"). Install the
pre-commit hooks once per clone to run the quick ones on every commit:
`pipx install pre-commit && pre-commit install`.

## CI and releases

- **CI** (`.github/workflows/ci.yml`) runs on every PR and on pushes to `main` and `prod`: pnpm and
  pip audits, Prettier, ESLint/oxlint, Vitest, the type-checked build, Ruff, Django's checks
  (including `check --deploy`), the missing-migrations check, pytest against PostgreSQL, the
  production image becoming healthy, and merge-conflict dry runs.
- **Branches:** work lands on `main` through PRs; `prod` is production. A workflow keeps a
  **"Release: main → prod"** PR open; merging it is the release
  ([docs/branches-and-releases.md](docs/branches-and-releases.md)).

## Documentation

| Doc                                                            | Covers                                                         |
| -------------------------------------------------------------- | -------------------------------------------------------------- |
| [docs/architecture.md](docs/architecture.md)                   | Layout, frontend layers, backend apps, a request end to end    |
| [docs/backend.md](docs/backend.md)                             | API conventions, settings, health checks, how the app calls it |
| [docs/auth-and-access.md](docs/auth-and-access.md)             | Sign-in, invite-only people, dev login, guards, logout         |
| [docs/security.md](docs/security.md)                           | The security rules every change follows                        |
| [docs/statements.md](docs/statements.md)                       | Statement PDF extraction, the reconciliation checks, commands  |
| [docs/testing.md](docs/testing.md)                             | Tests on both sides, fixtures, factories and fakes             |
| [docs/adding-a-feature.md](docs/adding-a-feature.md)           | A new backend area and its screen, step by step                |
| [docs/branches-and-releases.md](docs/branches-and-releases.md) | `main`, `prod` and the release PR                              |
| [docs/using-the-template.md](docs/using-the-template.md)       | Template setup: rename, Firebase, `prod`                       |
