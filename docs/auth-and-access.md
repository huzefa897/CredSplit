# Sign-in and access

## Sign-in (app)

Sign-in is **Google, through Firebase Authentication**, behind a provider-agnostic layer. The app only uses `services/auth.service.ts`, which talks to an `AuthProvider` (`services/authProviders/types.ts`); the Firebase implementation in `services/authProviders/firebase/` is the only code importing the Firebase SDK (ESLint enforces it), and creates the Firebase app lazily (`config.ts`) from `VITE_FIREBASE_*` in `.env.local`. Firebase keeps the session itself and restores it **asynchronously**: `authStore.init()` subscribes once and resolves on the first auth state, `ready` says it has, and the route guards `await` it before deciding. Missing config leaves the app signed out with `loginNotice` shown on login.

`LoginView` is one **Continue with Google** button (`components/auth/GoogleSignInButton.vue`). It calls `authStore.signIn('google')`, which opens Firebase's `signInWithPopup` straight from the click (browsers block popups opened later) and always asks which account (`prompt: select_account`), so a shared device doesn't sign in the wrong person. Closing Google's window is `cancelled` and shows nothing; a blocked popup, a disabled account or a setup problem is explained under the button. The provider maps Firebase errors to `AuthErrorCode` (`services/authErrors.ts`) and the store words them; an outage is never shown as a refusal. There's no redirect fallback: without Firebase's `/__/auth/*` pages served from the app's own domain, redirects fail in Safari. `App.vue` watches the auth user: if Firebase ends the session elsewhere (another tab, disabled account) it clears per-user state and leaves protected pages; if it switches straight to another account, it clears the previous person's state and loads the new account's `/me`.

**Who the backend says you are.** Firebase proves the Google account; the backend decides whether that account may use the app. `HomeView` loads `stores/me.ts`, which calls `GET /api/v1/me/` (`services/me.service.ts`). If it answers 403 `not_registered`, the store ends the Firebase session (`authStore.endSession`) and login explains why. Any other failure is an **error with Retry** (`useAutoRetry` retries transient ones), never an empty account. A late answer for an account that has since signed out is discarded.

**Logout** (`composables/useLogout.ts`) signs out of Firebase and returns to login. Per-user stores clear themselves when the signed-in account signs out or changes: `stores/me.ts` watches `authStore.user` (synchronously) and drops the previous person's answer, so neither logout nor `App.vue`'s watcher has to remember to. A new store that holds a person's data does the same.

**Inactivity timeout** (`composables/useInactivityTimer.ts`, mounted in `App.vue`): the session ends after 15 minutes of no user activity (no mouse, keyboard, scroll or touch events on `window`). Activity events reset the countdown; resets are throttled to once per second. If the device slept past the deadline, the next activity signs out at once. On expiry the user is fully signed out via `useLogout` and `loginNotice` says why. The timer only runs while signed in. Change `INACTIVITY_MS` (or remove the composable from `App.vue`) if a project needs longer sessions.

### Switching auth provider

The frontend depends only on the `AuthProvider` interface (`signInMethods`, `onAuthStateChanged`, `signIn(method)`, `getAuthorization` (the full `Authorization` header value, e.g. `Bearer <token>`), `signOut`), so another provider (Supabase, Auth0, Cognito, ...) is a new adapter, not a rewrite:

1. Implement `AuthProvider` in `services/authProviders/<name>/`. Map the SDK's errors to `AuthError` there; never let its types or errors out.
2. Point `authProvider` in `services/authProviders/index.ts` at it (`withDevLogin(yourProvider)`, which keeps dev login working).
3. **Delete the Firebase adapter before removing its SDK:** the whole `services/authProviders/firebase/` folder (`index.ts`, `config.ts` and its `__tests__/`). `vue-tsc` and Vitest still compile and run those files while they exist, and they import `firebase/app` and `firebase/auth`, so uninstalling the package first makes the type-check and the tests fail with missing-module errors even though nothing else uses Firebase.
4. Then replace the `VITE_FIREBASE_*` variables (`.env.example`, `env.d.ts`, your `.env.local`) and drop the package with `pnpm remove firebase`.
5. Give the new adapter tests like the ones you deleted; the rest of the suite uses a fake provider and needs no change.
6. Check nothing still points at the old SDK: `pnpm format && pnpm nx run-many -t lint:check test build`, and `git grep -nE "from ['\"]firebase" -- src` should print nothing (a plain `git grep firebase` also matches harmless names and comments).
7. On the backend, verify the new provider's tokens instead of Firebase ID tokens (`accounts/firebase.py`, and `FirebaseAuthentication.identify` in `accounts/authentication.py`: `SchemeAuthentication` there already handles the header, the inactive check and the 401 challenge, and `DevAuthentication` is its other subclass); `firebase_uid` would hold the new provider's user id.

A new sign-in method (e.g. Microsoft) is a `SignInMethod` value, support in the provider, and a button on `LoginView`.

## Sign-in (backend)

- `AUTH_USER_MODEL` is `accounts.User` (`AbstractUser` + nullable unique `firebase_uid`, a unique `email` and an optional `name`). Set before the first migration: swapping the user model later is painful, so extend this one.
- Auth is Firebase ID tokens (`Authorization: Bearer`) verified in `accounts/firebase.py` (with revocation and disabled-user checks), the only module that imports `firebase_admin`; it raises its own `InvalidFirebaseTokenError` (→ 401) or `FirebaseUnavailableError` (→ 503, never reported as a bad login). Never trust a UID or email from the request body. Django admin keeps its own session login.
- **Sign-in is invite-only.** A person (`accounts.User`, "People" in admin) is invited when an admin adds them with their **Google email** (required on the add form; unique ignoring case, stored lowercased). Admin doesn't call Firebase to invite: the person's **first Google sign-in links them** (`accounts/services.py` `get_registered_user`). The token is matched by UID first; with no person linked to it, it links the invited person whose email it carries, only if the sign-in provider is `google.com`, Google has verified the email (`email_verified` is `true`), and that person isn't linked yet. From then on only the UID is matched, even if the Google account's email changes. Anything else gets 403 `not_registered` and creates nothing.
- **Ending sign-in:** changing or removing a linked person's email in admin unlinks them and revokes their Firebase sessions (`unlink_if_email_changed`, the last step of the admin save, inside its transaction: if Firebase is unreachable nothing is saved). The API also refuses anyone without an email, so an older token stops working. Making the person inactive blocks them too.
- **Admin and app access are separate:** admin portal access is `is_staff`/`is_superuser` with a username and password; app people get an unusable password, so a Google sign-in never opens admin. Django's Groups are hidden in admin: app permissions belong on the project's own models.
- **Configuration** (`backend/.env`): `FIREBASE_PROJECT_ID` (the web app's project) and either `GOOGLE_APPLICATION_CREDENTIALS` (the path to a service-account JSON key kept outside the repository) or the key's fields one per variable (`FIREBASE_PRIVATE_KEY`, `FIREBASE_CLIENT_EMAIL`, …; needed in Docker).

`GET /api/v1/me/` answers `{id, name, email}` (`accounts/serializers.py` `MeSerializer`). Add fields there and to `types/me.ts` and `parseMe` together.

## Dev login (local development only)

To work locally without Google (or without any Firebase config), sign in as an existing person by email:

1. `backend/.env`: `DJANGO_ENV=dev`. Settings refuse to start with it unless `DJANGO_DEBUG=True` and `DJANGO_ALLOWED_HOSTS` lists only local hosts ([security.md](security.md#14-production-settings-debug-off)).
2. `.env.local`: `VITE_DEV_LOGIN_EMAIL=<email of a person in the database>` (add one in admin). Restart the dev server (`pnpm nx run web:serve`).
3. The login page shows **Dev sign-in as …** under the Google button.

How it works: `services/devLogin.ts` keeps the email in `localStorage` (only when it matches `VITE_DEV_LOGIN_EMAIL`), and the dev adapter (`services/authProviders/withDevLogin.ts`, which wraps whichever real provider is selected; `authService` knows nothing of it) reports that person as signed in without touching Firebase, sends `Authorization: Dev <email>` from `getAuthorization()` instead of a Bearer token, and ends the session on logout (with any Google session Firebase kept, so a reload doesn't sign back in as it). A dev session the backend refuses (401, e.g. it isn't on `DJANGO_ENV=dev`) is ended and the login page says how to turn dev login on. With dev login on and no dev session, Firebase is optional. The backend's `accounts/authentication.py` `DevAuthentication` (installed only with `DJANGO_ENV=dev`) only answers connections from this machine (a loopback peer address, which a caller can't fake the way it can the `Host` header), so it works with Django and the Vite dev server both on the host, whose proxy connects from `127.0.0.1`, but not with `docker compose --profile app`, where the Vite container connects over the Docker network (use Google sign-in there). It finds the active person with that email, ignoring case, and never creates one: an unknown email is 403 `not_registered`, as with Google. In a production build `import.meta.env.DEV` is false, so none of it runs (CI checks the build with `scripts/check-no-dev-login.sh`), and without `DJANGO_ENV=dev` the backend answers a `Dev` header with 401.

## Route guards

Route guards live in `router/index.ts` (`meta.requiresAuth`, `meta.guestOnly`) and are async: they wait for `authStore.init()`. Signed out, a `requiresAuth` route goes to login; signed in, login goes home; unknown paths go home (and from there to login when signed out). Pinia is installed before the router in `main.ts` so guards can use stores. **Guards are UX only:** the backend enforces authentication on every request.
