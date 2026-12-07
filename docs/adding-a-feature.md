# Adding a feature

A worked path for a new domain area, here called **notes** (a person's own notes). Follow the layers top to bottom; each step names the doc with the rules. Work test-first at every step: write the failing spec, then the code that makes it pass ([CLAUDE.md](../CLAUDE.md#testing)).

## Backend

1. **The app.** From `backend/`: `pipenv run python manage.py startapp notes`. Then:
   - add `"notes"` to `INSTALLED_APPS` (`config/settings.py`)
   - add `!notes/` to `backend/.dockerignore` (an allowlist: the image leaves out anything not on it)
   - add `"notes"` to `known-first-party` in `backend/pyproject.toml`
   - replace `notes/tests.py` with a `notes/tests/` package (`__init__.py`, `factories.py`)
2. **The model** (`notes/models.py`): fields, `Meta` ordering and constraints, `clean()` for invariants, `__str__`. A UUID primary key (`id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)`) keeps ids unguessable. An owner is a `ForeignKey(settings.AUTH_USER_MODEL, ...)`.
3. **The migration:** `pipenv run makemigrate`, read it, commit it with the model.
4. **Scoping:** one function that returns what a person may see, e.g. `notes/queries.py` `notes_for_user(user)`, used by every view, so others' records 404 and never appear in lists ([security.md](security.md#3-row-level-security)).
5. **The serializer** (`notes/serializers.py`): explicit camelCase fields (`createdAt = serializers.DateTimeField(source="created_at", read_only=True)`), server-assigned fields read-only, validation here and in the model ([backend.md](backend.md#api-conventions)).
6. **Logic that spans models or needs a transaction** goes in `notes/services.py`; views call it.
7. **The views** (`notes/views.py`): a `ModelViewSet` (or only the mixins you need) with `get_queryset()` returning `notes_for_user(self.request.user)` and `perform_create()` setting the owner from `request.user`, never from the body. Authentication, throttling and pagination are already the defaults.
8. **The route:** `router.register("notes", NoteViewSet, basename="note")` in `config/urls.py`.
9. **Admin** (`notes/admin.py`), if staff need it.
10. **Tests** (`notes/tests/`): `make_note()` in `factories.py`; tests with the `signed_in_client` fixture for each endpoint: the happy path, validation errors (400 with the field), someone else's note (404, absent from the list), signed out (401) ([testing.md](testing.md#backend)).
11. `pipenv run lint && pipenv run format:check && pipenv run check && pipenv run python manage.py makemigrations --check --dry-run && pipenv run test`.

## Frontend

Everything for the area lives in one folder, `src/features/notes/`, with an `index.ts` that exports only what other features need (usually the store and types); other code imports `@/features/notes`, never its internals (ESLint); create only the sub-folders you need (`types/`, `services/`, `stores/`, `components/`, `views/`), each with its own `__tests__/`. Don't add top-level `views/`, `components/` or `stores/` folders: those are for the feature, and `src/shared/` is for what several features use ([architecture.md](architecture.md#frontend-src)).

1. **The type** (`src/features/notes/types/note.ts`): what the app works with, camelCase like the API.
2. **The service** (`src/features/notes/services/note.service.ts`): `noteService.list()`, `create()`, … calling `api` (`@/shared/services/api`) and catching into `toApiError`; a `parseNote(data: unknown): Note` that validates the shape and throws `ApiError('invalid-response')` (see `features/auth/services/me.service.ts`). Paginated lists come back as `{count, next, previous, results}`. Only services may import `axios` (ESLint).
3. **The fake** (`src/test/mocks/noteService.ts`) with `resetNoteService()`, and the service's spec (`src/features/notes/services/__tests__/note.service.spec.ts`).
4. **The store**, only if the state is shared across screens (`src/features/notes/stores/note.ts`, a setup store with `status`, `error`, the data and actions; see `features/auth/stores/me.ts`). Guard every call with `createSessionScope` so a late answer or an account change can't write stale data (see `stores/groups.ts`). A failed load sets `status: 'error'` and a message, never an empty list. Writes call the service and update state only after the backend confirms. If it holds a person's data, clear it in `useLogout` and in `App.vue`'s user watcher. Spec in `stores/__tests__/`.
5. **Components** (`src/features/notes/components/`, e.g. `NoteForm.vue`): props in, events out, no router or services (ESLint rejects a service import). Use shadcn-vue primitives (`pnpm dlx shadcn-vue@latest add <name>`, which installs into `src/shared/ui/`), theme tokens, Phosphor icons. Specs mount with props and assert output and emitted events. A component that two features need moves to `src/shared/components/`.
6. **The view** (`src/features/notes/views/NotesView.vue`): loads the store, wires it to components inside `AppLayout` (`@/shared/layouts/AppLayout.vue`), shows `LoadingRegion` + skeletons while loading and an inline `role="alert"` error with Retry (`useAutoRetry` for transient failures). Spec with the fakes.
7. **The route** in `src/router/index.ts`, lazy-loaded, with `meta: { requiresAuth: true }`, and a link to it (e.g. in `AppLayout`'s header).
8. `pnpm format && pnpm nx run-many -t lint:check test build`.

## Then

- A doc for the area (`docs/notes.md`: the model, rules, API, store, screens) and a row in `CLAUDE.md`'s table.
- New environment variables in the matching `.env.example`.
- A PR against `main` ([branches-and-releases.md](branches-and-releases.md)), saying what changed, the migration, and what wasn't verified.
