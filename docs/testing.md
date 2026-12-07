# Testing

The rules (test-driven development, tests ship with every change, where they live, what to assert) are in `CLAUDE.md`. This covers the tools, fixtures and fakes.

## Frontend

Vitest + `@vue/test-utils` in jsdom (`vitest.config.ts`, setup in `src/test/setup.ts`). `pnpm test` runs them once; `pnpm test:watch` watches.

**Tests never touch Firebase or the API:** mock the services with the shared fakes in `src/test/mocks/`:

- `vi.mock('@/services/auth.service', () => import('@/test/mocks/authService'))`, calling `resetAuthService()` in `beforeEach`. `signInAs(user?)` sets the session the auth provider "restores" (default `testUser`); a user whose id starts with `dev:` counts as a dev session. `features/auth/services/auth.service.ts`'s own spec uses a fake `AuthProvider`, and `authProviders/__tests__/withDevLogin.spec.ts` wraps one to test dev login; only `services/authProviders/firebase/__tests__/` mocks the Firebase SDK.
- `me.service` is mocked for **every** test by `src/test/setup.ts` (home loads it as soon as someone signs in) with `src/test/mocks/meService.ts`: `meService.getMe` resolves `testMe` until a test changes it; `resetMeService()` in `beforeEach`. Its own spec uses the real service (`vi.unmock('@/services/me.service')`) and spies on `api.get`.
- `statement.service` and `group.service` have fakes in `src/test/mocks/statementService.ts` and `groupService.ts` (`resetStatementService()`, `testStatementDetail`, `testReviewDetail` for a statement with a failing check and an unmatched line, `testRows`, `testCard`). Backend statement tests build a stored statement from the synthetic PDF with `statements/tests/factories.make_statement()` (`mutate=` damages the stored rows the way a misread would, so a test can correct them) and use `statements/tests/pdfs.py` for files that are wrong in one way.
- A new service gets a fake in the same shape: an object of `vi.fn()`s with the service's methods, sensible default answers, and a `reset<Name>Service()` that restores them.

Patterns:

- **Stores:** `setActivePinia(createPinia())` in `beforeEach`; act through actions, assert state.
- **Views:** create a pinia, `await router.push({ name, force: true })` (the router is shared across tests, so force a path that may already be current), mount with `global: { plugins: [pinia, router] }`, `await flushPromises()`. Unmount what you mount (`afterEach`), or a view from one test can react to the next one's navigation.
- **Services:** spy on `api.get`/`api.post` (`vi.spyOn(api, 'get').mockResolvedValue({ data })`) and assert the parsed result, the `ApiError` kind for failures, and `'invalid-response'` for malformed data.

## Backend

pytest + pytest-django (`backend/pyproject.toml`: settings module, `tests.py` and `test_*.py` files). `pipenv run test` runs them against a throwaway test database, so PostgreSQL must be up.

- **`backend/conftest.py`** runs every test with a dummy cache (so rate limits never carry over between tests; rate-limit tests override `CACHES` with a real one and patch `SimpleRateThrottle.THROTTLE_RATES`) and silences console log output (`assertLogs` and `caplog` still see every record). Its fixtures, for plain `def test_...` functions:
  - `api_client`: a DRF `APIClient` with nobody signed in
  - `user`: a person who can sign in (`make_user()`)
  - `signed_in_client`: `api_client` authenticated as `user` (`force_authenticate`, no Firebase)
  - plus pytest-django's own (`db`, `client`, `admin_client`, `settings`, `django_assert_num_queries`).
- **Factories** are plain functions in `<app>/tests/factories.py`, one per model, `make_<model>(**overrides)`: valid defaults, saved through the model's manager, overridable by keyword. `accounts/tests/factories.py` has `make_user()` (linked to a fake Firebase UID, with an `example.com` email) and `make_admin()`. Import them across apps.
- `django.test.TestCase` classes work too (most of `accounts` and `config` are written that way); use whichever reads better, functions for new code.
- **Never call live Firebase:** mock `accounts.authentication.verify_firebase_token` (or `accounts.firebase.auth`) and give it claims; `accounts/tests/test_authentication.py` shows how.
- Concurrency tests (`TransactionTestCase` with threads, like the admin login throttle's) need PostgreSQL, which is all the project runs on.

Example:

```python
from accounts.tests.factories import make_user


def test_lists_only_my_things(signed_in_client, user):
    mine = make_thing(owner=user)
    make_thing(owner=make_user())

    response = signed_in_client.get("/api/v1/things/")

    assert response.status_code == 200
    assert [t["id"] for t in response.json()["results"]] == [str(mine.id)]
```
