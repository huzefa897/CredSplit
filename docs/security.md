# Security

The rules every change follows and what's already in place. Read it before any backend, auth, API or dependency change, and update it in the same change as the work.

## Checklist

| #   | Item                             | In place                                                                                          |
| --- | -------------------------------- | ------------------------------------------------------------------------------------------------- |
| 1   | Protect admin routes             | In Django (separate login, configurable path, throttled); network limits are a hosting decision   |
| 2   | Server-side access, always       | Rule; authentication required by default                                                          |
| 3   | Row-level security               | Rule: scope querysets in the app; PostgreSQL RLS not used                                         |
| 4   | Hash passwords                   | Argon2 for admin; the app has no passwords                                                        |
| 5   | No auth tokens stored by the app | Firebase keeps its own session                                                                    |
| 6   | Secrets stay server-side         | Rule; `.env` files gitignored, images hold no secrets                                             |
| 7   | No secrets in logs               | Rule + logging config                                                                             |
| 8   | Parameterised SQL                | Rule: ORM only                                                                                    |
| 9   | Validate form inputs             | Rule: the backend is the authority                                                                |
| 10  | Block XSS                        | Vue escaping, no `v-html` with user data, Django's security headers; CSP at the host              |
| 11  | Validate uploads                 | Statement PDFs: size, content type, page limit, private storage, owner-only download (section 11) |
| 12  | Rate-limit all requests          | Per address, per person, writes, health checks, admin login                                       |
| 13  | Tighten CORS                     | Explicit origins, `/api/` only, no credentials                                                    |
| 14  | Production settings, DEBUG off   | From the environment; `check --deploy` in CI                                                      |
| 15  | Patch dependencies               | pnpm and pip audits in CI, Dependabot weekly                                                      |

All settings below come from the environment; `backend/.env.example` lists every variable.

## 1. Protect admin routes

- **Django admin** uses Django's session login and needs `is_staff`. App people get an unusable password (`accounts/admin.py`), so a Google sign-in never opens admin. Admin access and app access are separate permissions ([auth-and-access.md](auth-and-access.md)).
- **Its path** is `DJANGO_ADMIN_PATH` (default `admin/`). Use a non-obvious one in production.
- **Failed logins are throttled** (`config/middleware.py` `AdminLoginThrottleMiddleware`): 5 failures per address and username, or 20 per address across usernames, within 15 minutes, then 429 with `Retry-After`. Each attempt is reserved **before** the password is checked, under a row lock in PostgreSQL (`accounts.AdminLoginAttempts`), so a burst of simultaneous guesses can't slip past the limit and every process shares the count. A successful login clears that username's count.
- **App routes:** the guards in `router/index.ts` are UX only. Every API endpoint checks access itself (item 2).
- **Left to hosting and staff:** restrict admin by network or VPN where possible, and consider 2FA for staff (e.g. `django-otp`).

## 2. Server-side access, always

- DRF requires authentication by default (`IsAuthenticated` + `FirebaseAuthentication`). A public endpoint opts out explicitly with `AllowAny` and `authentication_classes([])`; only `/api/v1/health/` and `/api/v1/ready/` do.
- Every request is checked on the server: never trust a UID, email, role, owner, id, rate or total from the request. The server derives them from the verified token and the database.
- Check permissions on every write, in the view or service, from the database.

## 3. Row-level security

- **In the app:** scope every query to what the signed-in person may see by filtering the queryset (one helper per scope, e.g. `things_for_user(user)`, used by every view), so others' records 404 and never appear in lists. Object permissions alone are not enough.
- **PostgreSQL RLS** isn't used: the app connects as one database role. Revisit if anything other than Django gets database access.
- **On a hosted PostgreSQL with its own API** (e.g. Supabase's Data API): turn that API off, or every table is public to anyone with the project's key.

## 4. Hash passwords

- The app has no passwords: sign-in is Google through Firebase. An invite is claimed only by a `google.com` sign-in with a Google-verified email, and never relinks a person already linked ([auth-and-access.md](auth-and-access.md)).
- Admin passwords are hashed with **Argon2** (`PASSWORD_HASHERS`, `argon2-cffi`); older hashes are upgraded at the next login. The password validators in `settings.py` apply.
- Never store or log a password.

## 5. No auth tokens stored by the app

- The app never stores the Firebase ID token. `shared/services/api.ts` asks the registered `ApiAuth` (the auth feature's `apiAuth`, which calls `authService.getAuthorization()`) for it on each request; Firebase caches and refreshes it. Never put a token in `localStorage`, `sessionStorage`, a cookie, a URL or a store.
- The Firebase SDK keeps its own session (with a refresh token) in IndexedDB, so people stay signed in after a reload; logout clears it. For stricter sessions, `browserSessionPersistence` (per tab) or `inMemoryPersistence` is a one-line change (`setPersistence` in `services/authProviders/firebase/config.ts`).

## 6. Secrets stay server-side

- Backend secrets (`DJANGO_SECRET_KEY`, the database password, the Firebase service-account key's path or fields) come from the gitignored `backend/.env` in development and the host's environment in production. Keep the service-account JSON outside the repository. The key's fields are read into `FIREBASE_SERVICE_ACCOUNT_KEY`, which Django's error pages mask; never log it. The image holds no secrets (`backend/.dockerignore` is an allowlist).
- `VITE_*` variables are bundled into the app and are **public**: never put a secret in one. The Firebase web config is public by design.
- Database dumps hold every record: treat them as secrets. `.gitignore` refuses `*.dump`.
- Pre-commit's `detect-private-key` hook refuses committed keys.

## 7. No secrets in logs

- Never log tokens, `Authorization` headers, passwords, request bodies or personal data (emails, phone numbers). Log ids (`user.pk`) instead.
- **Logging config** (`LOGGING` in `settings.py`): plain console logs at `DJANGO_LOG_LEVEL`, collected by the host. Django's `mail_admins` handler is not used, since it would email request details.
- `accounts/services.py` logs a user id when it links a sign-in; `accounts/firebase.py` logs exceptions when Firebase is unavailable (invalid tokens aren't logged); `django.request` logs the path of 4xx and 5xx responses, not headers or bodies; the readiness check logs only the database error's type.
- **When hosting:** make sure the proxy's access logs don't record the `Authorization` header. Gunicorn's access log records the request line only.

## 8. Parameterised SQL

- Use the Django ORM only. No `raw()`, `extra()`, `RawSQL` or `cursor()` in app code (the readiness check's `SELECT 1` aside). If raw SQL is ever unavoidable, pass values as parameters, never by string formatting.
- Validate query-string filters before they reach a queryset, so bad input is a 400, never a 500.

## 9. Validate form inputs

- Validate on both sides. The app's validation is for UX; the backend is the authority: serializers with explicit fields, model `clean()`, and database constraints behind both.
- Serializers refuse unknown, server-assigned and derived fields rather than ignoring them. Money is `Decimal` on the server.

## 10. Block XSS

- Vue escapes text interpolation. Never use `v-html` or `innerHTML` with user data. Never build URLs from user input without encoding (`encodeURIComponent`).
- If a login redirect is added (`?redirect=`), follow only same-app paths.
- The API returns JSON only.
- **Django's responses** carry `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin`, `Cross-Origin-Opener-Policy: same-origin` and `X-Frame-Options: DENY`, stated explicitly in `settings.py` and tested.
- **The app's own headers** come from whatever serves `dist/`. Send the same four, HSTS, and a **Content-Security-Policy**; start it as `Content-Security-Policy-Report-Only` until Google sign-in (Firebase's popup and its auth-domain iframe) has been checked in the browser. A starting policy:

  ```
  default-src 'self';
  script-src 'self' https://apis.google.com;
  frame-src https://<VITE_FIREBASE_AUTH_DOMAIN>;
  connect-src 'self' https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://www.googleapis.com;
  img-src 'self' data:;
  font-src 'self' data:;
  style-src 'self' 'unsafe-inline';
  object-src 'none';
  base-uri 'self';
  frame-ancestors 'none'
  ```

  With a separate API domain, add its origin to `connect-src`. Add a source only when a reported violation needs it.

## 11. Validate uploads

The one upload is a statement PDF (`POST groups/{id}/statements/`, [statements.md](statements.md)). The rules, and where each is enforced:

- **Size is checked on the server.** A request body over 10.25 MB is refused before it is read (`MAX_BODY_BYTES`); the file itself is limited to 10 MB (`statements/limits.py`, `pdfinfo.check_pdf`). `DATA_UPLOAD_MAX_MEMORY_SIZE` (1 MB, for non-file data) and `FILE_UPLOAD_MAX_MEMORY_SIZE` (5 MB, larger files go to a temporary file) are set in `config/settings.py`.
- **The type is checked by content**, never by the file name or `Content-Type`: the bytes must start with `%PDF-` and open as a PDF. Encrypted files, files over 30 pages and PDFs with no text layer are refused, each with its own code. Nothing else is accepted, and no XML is parsed.
- **Stored under a random name, outside the web root**: `PRIVATE_MEDIA_ROOT` (`statements/storage.py`). The storage has no URL and nothing serves it as static or media. The uploaded name is personal: it is kept only in the owner's upload history, never in the file name and never in logs. A refused file is not kept. Production must point `PRIVATE_MEDIA_ROOT` at a persistent volume the app can write to; object storage replaces it in phase 07.
- **Served only to the owner, as a download**: `GET statements/{id}/pdf/` is authenticated, scoped through `groups_for_user` (another person's statement is a 404) and answers with `Content-Disposition: attachment`, `nosniff` and `no-store`. The app fetches it as a blob. Another origin for downloads comes with object storage.
- **Scoped like any other record** (item 3): every statement, row, PDF and history query starts from `groups_for_user`.
- **Rate-limited**: uploads have their own limit per person (`DJANGO_THROTTLE_UPLOADS`, 10/minute).
- **No statement content in logs or errors**: error bodies carry codes and ids only, and `pdfminer` and `pdfplumber` are held at WARNING because they print the PDF's text at DEBUG.

## 12. Rate-limit all requests

Every API request is limited (`config/throttling.py`); over a limit is 429 with `Retry-After`, and the app says to wait a minute (`ApiError` `'rate-limited'`, `RATE_LIMITED_MESSAGE`) while its automatic retries wait for `Retry-After` (`shared/services/rateLimit.ts`). The limits:

- **Per address, before authentication** (`ApiRateLimitMiddleware`, `DJANGO_THROTTLE_ADDRESS`, default 300/minute), on every `/api/` request except the health checks. It's middleware because DRF checks throttles only after authentication, so requests with no token or a bad one would otherwise never be counted.
- **Per signed-in person** (`UserRateThrottle`, `DJANGO_THROTTLE_USER`, default 300/minute).
- **Writes per person** (`WriteRateThrottle`, `DJANGO_THROTTLE_WRITES`, default 30/minute): POST, PUT, PATCH and DELETE.
- **Assignments** (`assignments` scope, `DJANGO_THROTTLE_ASSIGNMENTS`, 240/minute) on assignment writes, replacing the general write limit there because one tap is one write; **bulk** (`assignment_bulk`, `DJANGO_THROTTLE_ASSIGNMENT_BULK`, 30/minute) on suggest and accept-all. The assignment endpoints are owner-scoped (other people's statements and categories are 404) and never log statement text.
- **Health and readiness** (`HealthCheckRateThrottle`, `DJANGO_THROTTLE_HEALTH`, default 10/minute per address, shared by the two), counted in the process's memory (the `health` cache, bounded), never in PostgreSQL, so pings cost no database work.
- **Admin login** (item 1).

In production:

- **Proxies:** behind a proxy, set `DJANGO_NUM_PROXIES` to how many there are, so each client's own address is read from `X-Forwarded-For`. The default `0` ignores that header, which clients can forge; never `None`, which would make DRF trust all of it.
- **Shared counts:** the default local-memory cache is per process, so N workers give each person N times each limit. With more than one process, set `DJANGO_SHARED_CACHE=true` to keep counts in PostgreSQL (`manage.py createcachetable` once per database).
- **Floods from many addresses** need protection at the network edge (a proxying CDN), not in the app.

The database-backed limits **fail open**: if the counts can't be read, the request goes through and a warning is logged, so a rate limit never takes the app down. Tests run with a dummy cache (`backend/conftest.py`); the rate-limit tests turn a real one back on.

## 13. Tighten CORS

- `CORS_ALLOWED_ORIGINS` is an explicit list from the environment: no wildcards, no `CORS_ALLOW_ALL_ORIGINS`. In production list only the app's origin; in development the Vite proxy means it can stay as it is.
- Only `/api/` sends CORS headers (`CORS_URLS_REGEX`); admin is same-origin only.
- Allowed request headers are django-cors-headers' defaults (`CORS_ALLOW_HEADERS`). A new custom request header (e.g. an idempotency key) must be added there too, or browsers on another origin block the request.
- Credentials are never allowed (`CORS_ALLOW_CREDENTIALS = False`): the API uses bearer tokens, not cookies.
- CORS is not authentication.

## 14. Production settings, DEBUG off

- `DEBUG` defaults to off (`DJANGO_DEBUG` must be `true` to turn it on), and `ALLOWED_HOSTS` comes from the environment.
- **HTTPS:** `DJANGO_SECURE_SSL_REDIRECT` redirects to HTTPS; `DJANGO_SECURE_HSTS_SECONDS` and `DJANGO_SECURE_HSTS_INCLUDE_SUBDOMAINS` set HSTS (preload is left out, its check silenced: it's a decision for the whole domain and slow to undo); behind a TLS proxy, `DJANGO_BEHIND_HTTPS_PROXY` trusts its `X-Forwarded-Proto`. All default to off, so local http works.
- **Cookies:** admin's session and CSRF cookies are HTTPS-only unless `DEBUG` is on (`DJANGO_SECURE_COOKIES` overrides). `DJANGO_CSRF_TRUSTED_ORIGINS` lists admin's HTTPS origin behind a proxy.
- **CI** runs `manage.py check --deploy --fail-level WARNING` with production-like settings, so a setting that weakens production fails the build.
- **Database over the internet:** `POSTGRES_SSLMODE=require`.
- **Dev login is development only** ([auth-and-access.md](auth-and-access.md#dev-login-local-development-only)). `DJANGO_ENV=dev` installs `DevAuthentication` (`Authorization: Dev <email>`, no token), so never set it outside a developer's machine. **The boundary is the connection:** it only accepts a request whose TCP peer (`REMOTE_ADDR`) is loopback, so even an instance wrongly started with it refuses every remote caller, whatever headers they send, and so does a request through a reverse proxy in another container. Keep it that way: never make it trust `X-Forwarded-For` or a private network range. Settings also refuse to start with it unless `DEBUG` is on and every allowed host is local. In the app it only exists in dev-server builds; CI fails if a production build contains it.
- **Caching:** every `/api/` response carries `Cache-Control: no-store, private` (`ApiNoStoreMiddleware`).

## 15. Patch dependencies

- **CI** fails on high or critical advisories in the frontend packages that ship to browsers (`pnpm audit --prod --audit-level high`), and on any known vulnerability in the locked Python packages (`pip-audit`).
- **Dependabot** (`.github/dependabot.yml`) opens weekly grouped updates for the frontend (pnpm), pip and GitHub Actions against `main`, and security updates as advisories appear. TypeScript major versions are ignored until typescript-eslint, vue-tsc and `@vue/compiler-sfc` support them; remove that `ignore` entry when they do.
- **`overrides` in `pnpm-workspace.yaml`** pin patched versions of two transitive packages: `@grpc/grpc-js` (from Firebase's Firestore, which the app doesn't use or bundle) and `stylus` (an optional Vite peer; the app has no Stylus files). Without them `pnpm audit` fails. Remove each once its parent moves past the affected versions.
