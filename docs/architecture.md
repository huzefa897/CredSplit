# Architecture

One repository, two applications: the Vue app at the root (`src/`, built by Vite) and the Django
API in `backend/`. They meet only over HTTP at `/api/v1/`. In development Vite proxies `/api` to
Django, so the app always calls its own origin.

```
Browser ── Vue app ── shared/services/api.ts ──HTTP /api/v1──▶ Django (DRF) ── PostgreSQL
              │                                              │
              └── authService ─ authProviders/ ─ Firebase ◀──┘ (verifies ID tokens)
```

## Frontend (`src/`)

Grouped by feature: each area owns its screens, components, store, service, types and tests under `src/features/<feature>/`; what several features use is in `src/shared/`.

| Folder                         | Holds                                                                                                                                                                                      |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `features/auth/`               | Sign-in and the account: `LoginView`, `AccountView`, the sign-in buttons, `auth` and `me` stores, `auth.service`, `me.service`, `devLogin`, `AuthError`, `useLogout`, `useInactivityTimer` |
| `features/groups/`             | Groups and members: the five group views and components, `groups` store, `group.service`, `timeZones`                                                                                      |
| `features/statements/`         | The statement journey and reading: views, components, `statements` and `createStatement` stores, `statement.service`, `useReadingStages`, bank/flow/line utils                             |
| `features/assignments/`        | Assigning transactions: cards and list views, shortcuts, swipe, categories screen, `assignments` store and service                                                                         |
| `features/home/`               | `HomeView` and the `overview` store (Home and Statements read each active group's statements through it)                                                                                   |
| `shared/ui/`                   | shadcn-vue primitives (generated; edited only where the [design system](design-system.md) differs)                                                                                         |
| `shared/components/`           | `common/` (skeletons, `ConfirmDialog`), `brand/` (the mark, Google logo), `layout/` (bottom nav, back bar)                                                                                 |
| `shared/layouts/`              | `AuthLayout`; `AppLayout` with the floating bottom nav: props in, events out, no navigation or services                                                                                    |
| `shared/composables/`          | `useAutoRetry` (backoff, online/visibility retries, respects 429s), `useTheme` (light, dark or system)                                                                                     |
| `shared/utils/`, `shared/lib/` | Pure helpers (`money`, `dates`, `banks`); `shared/lib/utils.ts` is shadcn-vue's `cn()` class-merging helper                                                                                |
| `shared/services/`             | The API client: `api` (Axios, attaches the token), `ApiError`, `rateLimit`                                                                                                                 |
| `services/authProviders/`      | The auth SDK adapters (Firebase, the dev-login wrapper); the only code that imports an auth SDK                                                                                            |
| `router/`, `test/`             | Routes and the async auth guards ([auth-and-access.md](auth-and-access.md#route-guards)); the shared service fakes                                                                         |

Inside a feature (only the folders it needs, each with its own `__tests__/`), each layer only calls the one below it:

| Layer              | Does                                                                                                   | Doesn't                                 |
| ------------------ | ------------------------------------------------------------------------------------------------------ | --------------------------------------- |
| `views/`           | Route-level screens: own navigation (`router.push`), load stores, wire them to components and layouts  | Call services directly                  |
| `components/`      | Forms and UI: props in, events out                                                                     | Use the router or services              |
| `stores/`          | Pinia setup stores for **shared** state; actions call services and own status/error                    | Hold state only one screen uses         |
| `services/`        | The only code that talks to external systems (the API, Firebase); returns app types, throws app errors | Leak Axios or Firebase types and errors |
| `types/`, `utils/` | App types; pure functions                                                                              | Side effects                            |

ESLint enforces the boundaries (`eslint.config.ts`): components may not import services (type imports are fine) or views; services may not import stores, components or views; stores may not import components, views or the router; only services may import `axios`; only `services/authProviders/<provider>/` may import an auth SDK; and `shared/` may not import from a feature. A feature is used by other features, `App.vue` and the router only through its `index.ts` (the stores, services, types and components it chooses to expose; the router also loads its `views/` lazily); tests may reach inside to mock a service. `shared/services/api.ts` gets the signed-in person's token from an `ApiAuth` adapter (`features/auth/services/apiAuth.ts`) that `main.ts` registers with `setApiAuth`, so it never imports the auth feature.

**Stale answers.** Every store that holds a person's data creates a `createSessionScope(() => authStore.user?.id ?? null, clear)` (`shared/stores/sessionScope.ts`). `scope.begin()` at the start of a call returns a ticket, true until the account changes (the store's `clear()` calls `scope.invalidate()`, and the scope calls `clear()` itself when the person changes) or, with a key (`scope.begin('group')`), until a newer call with that key starts; a store checks `live()` after each `await` and drops the answer if it's false. The `me` store keeps its own in-flight request sharing.

- `main.ts` installs Pinia **before** the router, so route guards can use stores.
- `App.vue` watches the signed-in user and clears per-user stores when it changes.
- Import with the `@/` alias (`@/features/groups/stores/groups`, `@/shared/ui/button`), never `../../`.

**The shell.** Screens render inside `AppLayout`: one centred column with a floating bottom nav (Home, Groups, Statements, Account), designed at 375px first ([design-system.md](design-system.md)). Home and Statements are read-only views over `features/home/stores/overview.ts`, which reads each active group's statement list and puts them together (the API has no cross-group statements endpoint, so this is one request per group); each statement opens on its own screen, and writes stay in the groups and statements stores.

**Errors and loading.** Services turn every failure into `ApiError` (with a `kind`: `unauthorized`, `forbidden`, `not-found`, `invalid-request` with `fieldErrors`, `conflict` with `details`, `rate-limited`, `unavailable`, `network`, `invalid-response`, `unknown`) or `AuthError`. Stores keep a `status` (`idle | loading | ready | error`) and a user-facing `error`; a failed load is an error with Retry, never empty data. Screens show skeletons while loading (`LoadingRegion` + `SkeletonLines`/`SkeletonRows`).

## Backend (`backend/`)

| Package        | Holds                                                                                                                                                      |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `config/`      | Settings (all from the environment), root URLs, cross-cutting middleware (rate limits, no-store, admin login throttle), default pagination, health views   |
| `groups/`      | Expense groups and their members, owner-scoped, with an activity log ([groups.md](groups.md))                                                              |
| `statements/`  | Credit card statement PDF to validated transactions: a Django-free `extraction/` core, `services.py`, management commands ([statements.md](statements.md)) |
| `assignments/` | Who owns each transaction, as shares: categories, suggestions, undo/redo events, `split_cents` ([assignments.md](assignments.md))                          |
| `accounts/`    | `accounts.User` (the person), Firebase token verification, invite-only linking, dev login, `/api/v1/me/`, the People admin                                 |
| `<app>/`       | One Django app per domain area you add ([adding-a-feature.md](adding-a-feature.md))                                                                        |

Inside an app:

- `models.py` — data and invariants (`clean()`, database constraints).
- `serializers.py` — the API's shape: explicit camelCase fields, validation of input.
- `views.py` — thin DRF views: authentication and permissions, scoping the queryset, calling a serializer or service.
- `services.py` — logic that spans models or needs a transaction (as `accounts/services.py` does). Views call it; it doesn't know about requests.
- `admin.py`, `migrations/`, `tests/` (with `factories.py`).

Only `accounts/firebase.py` imports `firebase_admin`; everything else gets verified claims or its own exceptions.

## A request, end to end

1. A view calls a store action (`meStore.load()`).
2. The store calls a service (`meService.getMe()`), which calls `api.get('/me/')`.
3. The Axios request interceptor adds `Authorization: Bearer <Firebase ID token>` (or `Dev <email>` in dev login).
4. Django's middleware rate-limits the address, then DRF's `FirebaseAuthentication` verifies the token and finds the person; `IsAuthenticated` applies by default; per-person throttles apply.
5. The view scopes its queryset to what the person may see and returns serialized JSON (paginated for lists), with `Cache-Control: no-store`.
6. The service validates the response's shape and returns an app type, or throws `ApiError`; the store sets `status` and `error`; the view renders.

## Shared conventions

- API under `/api/v1/`, camelCase JSON, `{count, next, previous, results}` lists: [backend.md](backend.md).
- Sign-in and access: [auth-and-access.md](auth-and-access.md). Security rules: [security.md](security.md).
- Docker: `compose.yaml` runs PostgreSQL alone (`docker compose up -d --wait db`) or the whole stack (`--profile app`); `backend/Dockerfile` is the production image (Gunicorn, non-root, `python -m config.healthcheck`).
