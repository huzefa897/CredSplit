# CredSplit

Splits credit card expenses. First milestone: validated extraction of statement PDFs (`backend/statements/`, [docs/statements.md](docs/statements.md)).
Vue 3 + TypeScript + Vite frontend and Django + DRF + PostgreSQL backend in one repository, with Google sign-in through Firebase.
Frontend stack: Vue Router, Pinia (setup stores), Tailwind v4, shadcn-vue (reka-ui), Axios. Backend: Django REST Framework, pipenv, pytest, Ruff.

## Commands

Frontend, from the repository root:

Use **pnpm** (never npm or yarn; `corepack enable` gives the pinned version). The frontend is the Nx project `web`; every script below is also an Nx target (`pnpm nx run web:<script>`).

- `pnpm nx run web:serve` — Vite dev server (proxies `/api` to Django on `127.0.0.1:8000`); `pnpm dev` is the same
- `pnpm build` — type-check (`vue-tsc`) + production build. Run it: the dev server does not type-check.
- `pnpm lint` — oxlint + ESLint with auto-fix; `pnpm lint:check` — same, no fixes (use for verification/CI)
- `pnpm format` — Prettier over `src/` (`pnpm format:check` to check only)
- `pnpm test` — Vitest, single run (`pnpm test:watch` to watch)
- `pnpm check:conflicts` — dry-run merges of the current branch into `main` and every other open PR's branch (`scripts/check-merge-conflicts.sh`, `--strict` to fail on PR-vs-PR conflicts). Textual conflicts only: a clean merge can still break the build.

Backend: PostgreSQL runs in Docker (`docker compose up -d --wait db` from the root, host port 5434); Django runs on the host with pipenv, from `backend/`:

- `pipenv run start` — dev server (`runserver`, port 8000)
- `pipenv run makemigrate` — `makemigrations`; `pipenv run migrate` — apply them
- `pipenv run test` — pytest (needs the database up)
- `pipenv run lint` — Ruff lint (`ruff check --fix .` to fix); `pipenv run format` — Ruff format (`pipenv run format:check` to check only)
- `pipenv run check`; `pipenv run dbcheck` prints `postgresql`

Or run everything in Docker with live reload: `docker compose --profile app up` (app on http://localhost:5173, Django on :8000; needs `backend/.env`). Run backend commands in it with `docker compose --profile app exec backend <command>` (e.g. `pytest`).

**Definition of done.** Before calling work done:

- Frontend: `pnpm format && pnpm nx run-many -t lint:check test build`
- Backend: `pipenv run lint && pipenv run format:check && pipenv run check && pipenv run python manage.py makemigrations --check --dry-run && pipenv run test`
- Docs updated in the same change (below), tests shipped with it (Testing).

CI (`.github/workflows/ci.yml`) runs the same checks on every PR and push to `main` and `prod`, plus the production image's health check and the conflict check on PRs (fails only on conflicts with the PR's base; conflicts with other PRs are warnings). Pre-commit hooks (`.pre-commit-config.yaml`; `pre-commit install` once) run the fast ones on each commit.

## Pull requests

`prod` is production. Work lands on `main` and reaches `prod` only through the release PR ([docs/branches-and-releases.md](docs/branches-and-releases.md)).

- **Base everything on `main`.** Fetch, then branch from `origin/main` (`git switch -c feature/<name> origin/main`), never from `prod` or the branch you happen to be on.
- **Open PRs against `main`:** `gh pr create --base main`. Never against `prod`.
- **Never merge to `prod` yourself**, not even a hotfix, unless the user explicitly asks for that hotfix. The "Release: main → prod" PR opens by itself; merging it (with a merge commit, not squash) is the release, and it's the user's call.
- **Before opening:** run the checks above and `pnpm check:conflicts`. The description says what changed and why, any migration and what rolling back would need, and anything not verified (e.g. not tried in a browser).
- **Opened against the wrong base?** Move it, don't open another: `git rebase --onto origin/main <old-base> <branch>`, `git push --force-with-lease`, then `gh pr edit <number> --base main`.

## How the app works: read the docs

The details of each part live in `docs/`, one file per area. **Before working on an area, read its doc** (and every doc your change touches), and keep it up to date in the same change. Add new detail there, not here. When a project adds a feature area, it adds a doc for it and a row here.

| Doc                                                            | Covers                                                                                                                                                                                                                                                                               |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [docs/architecture.md](docs/architecture.md)                   | The repository layout, the frontend's layers and the backend's apps, how a request flows from a view to the database                                                                                                                                                                 |
| [docs/backend.md](docs/backend.md)                             | Backend setup and conventions: env, apps, camelCase API, auth by default, pagination, errors, health checks; how the app calls it (`shared/services/api.ts`, `ApiError`)                                                                                                             |
| [docs/auth-and-access.md](docs/auth-and-access.md)             | Google sign-in (Firebase), invite-only people, `/me`, dev login, route guards, logout and the inactivity timeout                                                                                                                                                                     |
| [docs/groups.md](docs/groups.md)                               | Expense groups and members: the `groups` app, access and 409 rules, the API, the frontend store and screens; the product rules are in [docs/phases/02-groups-and-members.md](docs/phases/02-groups-and-members.md)                                                                   |
| [docs/assignments.md](docs/assignments.md)                     | Transaction assignment: share-based ownership, `split_cents`, undo/redo events, suggestions, participant-change resolution, the API, the store and screens, shortcuts, throttles                                                                                                     |
| [docs/design-system.md](docs/design-system.md)                 | The "Clinical utilitarian" design system: tokens (light and dark), fonts, control sizes, focus, the phone-first shell and floating bottom nav, status rules (never colour alone), the statement reading card                                                                         |
| [docs/security.md](docs/security.md)                           | Security rules (admin, access, tokens, secrets, logs, SQL, input, XSS, uploads, rate limits, CORS, production settings, dependencies); **read it before any backend, auth, API or dependency change**                                                                                |
| [docs/statements.md](docs/statements.md)                       | Statement PDF extraction and validation: the `statements` app, the five reconciliation checks, the rules (integer cents, never dedupe, private data), its commands and tests; the spike's measurements are in [docs/statements-spike-findings.md](docs/statements-spike-findings.md) |
| [docs/roadmap.md](docs/roadmap.md)                             | The product phases (spike to advanced features), their status, and where each phase's specification lives (`docs/phases/`)                                                                                                                                                           |
| [docs/testing.md](docs/testing.md)                             | How tests are written on both sides: pytest fixtures and factories, the shared service fakes                                                                                                                                                                                         |
| [docs/adding-a-feature.md](docs/adding-a-feature.md)           | Step by step: a new backend app and endpoint, then the frontend service, store, view and route                                                                                                                                                                                       |
| [docs/branches-and-releases.md](docs/branches-and-releases.md) | `main` and `prod`, the release PR workflow, hotfixes, the repository settings it needs                                                                                                                                                                                               |
| [docs/using-the-template.md](docs/using-the-template.md)       | Creating a new project from this template: what to rename and configure                                                                                                                                                                                                              |

## Architecture

The frontend is grouped by feature. Each feature owns everything for its area under `src/features/<feature>/` (today `auth`, `groups`, `statements`, `assignments`, `home`); what several features use lives in `src/shared/`.

```
src/features/<feature>/{views,components,stores,services,types,composables,utils}/   (only the folders it needs; each with its __tests__/)
src/shared/{ui,components,layouts,composables,utils,lib,services}/
src/services/authProviders/   the auth SDK adapters (Firebase), the only code that imports an auth SDK
src/{router,test,App.vue,main.ts,style.css}
```

Inside a feature, layering top to bottom — each layer only calls the one below it:

- `views/` — route-level screens. Own navigation (`router.push`) and wire stores to components.
- `components/` — forms and UI. Take props, emit events; no router, no service calls (ESLint enforces the service ban). A feature's components are flat in its `components/`.
- `stores/` — Pinia setup stores for **shared** state only. Components change state through store actions, not by assigning store refs.
- `services/` — the only place that talks to external systems (Firebase, the Django API; only services may import `axios`). Return app types from `types/`, never vendor types (e.g. `AuthUser`, not a Firebase user), and throw app errors (`AuthError`, `ApiError`), never Firebase or Axios errors. Validate responses rather than trusting their shape. Auth is provider-agnostic: only `services/authProviders/<provider>/` imports an auth SDK (ESLint enforces it); everything else goes through `authService` ([docs/auth-and-access.md](docs/auth-and-access.md#switching-auth-provider)).
- `composables/` (reusable component logic: `useLogout`, `useInactivityTimer`, `useReadingStages` in their features; `useAutoRetry`, `useTheme` in `shared/`), `types/`, `utils/` (pure functions).

Where things go: a feature is used by others only through its `index.ts` (its public surface: stores, types, a few components; ESLint rejects imports of its internals, tests excepted, and the router may also load its `views/`), and `shared/` never imports from a feature (`shared/services/api.ts` gets the token from an adapter that `main.ts` registers with `setApiAuth`). Stores that hold a person's data guard late answers with `createSessionScope` (`shared/stores/sessionScope.ts`): `scope.begin('key')` returns a ticket that goes false when the account changes or a newer call with that key starts, and the scope clears the store when the person changes. The statement review screen's logic is in `features/statements/composables/useStatementReview.ts`; `StatementView` only draws it. `shared/ui/` is generated by shadcn-vue (`pnpm dlx shadcn-vue@latest add <name>`; `components.json` points it there) — don't hand-edit unless necessary. `shared/components/` holds `common` (skeletons, `ConfirmDialog`), `brand` and `layout` (bottom nav, back bar); `shared/layouts/` the two layouts; `shared/lib/utils.ts` is shadcn-vue's `cn()` helper; `shared/services/` the API client (`api`, `ApiError`, rate-limit memory). `router/` holds the routes and async auth guards (UX only; the backend enforces access). A new feature is a new folder under `features/` ([docs/adding-a-feature.md](docs/adding-a-feature.md)); don't add top-level `views/`, `components/` or `stores/` folders.

Backend: one Django app per domain area next to `config/` (settings, URLs, cross-cutting middleware) and `accounts/` (people and sign-in). Views and serializers stay thin; put logic that spans models or needs a transaction in the app's `services.py`; only `accounts/firebase.py` imports `firebase_admin`. Details: [docs/architecture.md](docs/architecture.md).

## Testing

**Development is test-driven (TDD).** Write a failing test for the behaviour first, write the least code that makes it pass, then refactor with the tests green. A bug fix starts with a test that reproduces the bug (and fails without the fix).

**Every new component, store, util, endpoint or feature ships with tests in the same change.** When changing existing behaviour, update or add the tests that cover it.

- Frontend: Vitest + `@vue/test-utils` in jsdom. Tests live next to the code in `__tests__/` (e.g. `src/shared/services/__tests__/api.spec.ts`), named `*.spec.ts`.
  - Components: mount with props, assert rendered output and emitted events — not internal state.
  - Stores: use `setActivePinia(createPinia())` in `beforeEach`; test through actions and getters.
  - Services/utils: plain input → output, including invalid input.
  - Skip `shared/ui/` (generated). Test files are linted with `@vitest/eslint-plugin`.
  - Never touch Firebase or the API: use the shared service fakes ([docs/testing.md](docs/testing.md)).
- Backend: pytest + pytest-django, in a `tests/` package per app (or `tests.py`). Make data with `make_<model>()` factories in `<app>/tests/factories.py`; use the `conftest.py` fixtures (`api_client`, `user`, `signed_in_client`). Mock `verify_firebase_token`; never call live Firebase.

## Conventions

- Import via `@/` alias, not relative `../../`.
- Phone first: design every screen at 375px, then adapt up; one centred column inside `AppLayout` (floating bottom nav: Home, Groups, Statements, Account, and a raised purple Create button that starts the new-statement journey), tables as stacked rows on a phone, 44px touch targets. See [docs/design-system.md](docs/design-system.md).
- Use theme tokens (`bg-background`, `bg-card`, `text-muted-foreground`, `text-destructive`) rather than raw colours; never colour alone (every status has a glyph and a word); text pairs keep 4.5:1 (`src/__tests__/tokens.spec.ts`). Red is for destructive actions and failed checks, amber for warnings and unconfirmed (dashed outline plus a glyph). IBM Plex Sans for the interface, `font-mono` (IBM Plex Mono) for amounts, card digits and codes; text fields use the `field` class.
- Icons come from Phosphor (`@phosphor-icons/vue`, `Ph*` components, e.g. `PhCaretRight`); size them with `size-*` classes and use `weight="bold"` etc. instead of stroke widths. Don't draw inline SVG icons (brand marks aside).
- Errors are shown inline (`role="alert"`), never `alert()`. A failed load is an error with a way to retry, never an empty list.
- Loading states are skeletons in the content's place, never a "Loading…" line or a spinner that the content then pushes aside: shadcn-vue's `Skeleton`, arranged with `shared/components/common/SkeletonLines.vue` (label/value lines, optionally a card) and `SkeletonRows.vue` (list and table rows), inside `LoadingRegion.vue` (announces a label to screen readers, hides the shapes). A reload of content already shown keeps the controls (e.g. filters) and replaces only what's reloading. Skeletons don't pulse under `prefers-reduced-motion` (`style.css`). The one exception is the statement read: `StatementReadingCard` (stage-based progress, never 100% before the answer; a failure is an alert with Retry).
- Motion lives in `style.css`: `animate-page-in` (layout content, so every screen eases in), `animate-rise-in` (content that appears or changes in place; key the element to replay it) and a press-in on every `[data-slot=button]`. All of it is off under `prefers-reduced-motion`; don't hand-edit `shared/ui/` for motion.
- Writes validate, then update state only after the backend confirms. The backend calculates and validates anything that matters (totals, permissions, ids); it never trusts them from the request.
- API JSON is camelCase with explicit serializer fields; never expose whole models.
- Migrations: one per model change, generated (`pipenv run makemigrate`), reviewed and committed with the change. Never edit a migration that has reached `prod`; add a new one. A data migration needs a reverse, or says why it can't have one.
- Time zones: store UTC (`USE_TZ`); a place's own time zone belongs on its record, not in a constant.
- `VITE_*` env vars are public — never put secrets in them. Every env var is listed in `.env.example` or `backend/.env.example`; add new ones there.
- Add frontend packages with `pnpm add` (`pnpm add -D` for tooling) and backend ones with `pipenv install <name>`, committing the lockfile; justify each new dependency in the PR.

## Private data

Never commit `.env` files, service-account keys, database dumps, real people's data, email addresses, phone numbers or production IDs. Tests and fixtures use fictional data (`example.com`, `example.test`). Real credit card statements, anything extracted from them and the probe's dumps stay in `private/` and `out/` (gitignored, as is every `*.pdf` and `*.csv`); [docs/statements.md](docs/statements.md#private-data).

## Skills

Skills are task guides in `.claude/skills/<name>/SKILL.md`. Claude Code loads them automatically; other agents should open the matching `SKILL.md` and follow it before starting that kind of task.

- **Code review** — `.claude/skills/code-review-skill/SKILL.md`. Use it whenever you review code: a PR or diff someone asks about, and your own branch before opening a PR. Follow its four phases (context, high level, line by line, summary) and label findings by severity. In this repo focus on its Vue 3, TypeScript, Python/Django and CSS rows, and add these project checks:
  - Layering (Architecture above): no router or service calls in components, no vendor types outside `services/` (or `accounts/firebase.py` on the backend).
  - Tests ship with the change (Testing above).
  - Writes validate, then update state only after the backend confirms; a failed load is an error, never an empty list. The backend validates and calculates; it never trusts totals, permissions or ids from the request.
  - Nothing private committed (Private data above).
  - Security: the rules in [docs/security.md](docs/security.md) hold (server-side access, no stored tokens, no secrets in `VITE_*` or logs, ORM only, no `v-html` with user data).
