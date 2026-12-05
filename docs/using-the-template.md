# Using the template

How to start a new project from this repository.

## 1. Create the repository

- On GitHub, in this repository's **Settings > General**, tick **Template repository** (once).
- Then **Use this template > Create a new repository**. Include all branches is not needed: the new repository starts from `main` with one commit and none of this one's history.
- Or without GitHub: `git clone`, delete `.git`, `git init -b main`.

Then create `prod` from `main` (`git push origin main:prod`) and apply the settings in [branches-and-releases.md](branches-and-releases.md#repository-settings-it-needs).

## 2. Rename it

| Where                                   | What                                                                                  |
| --------------------------------------- | ------------------------------------------------------------------------------------- |
| `package.json`                          | `name` (the Nx project stays `web`, in `project.json`)                                |
| `index.html`                            | `<title>`                                                                             |
| `.env.example` / your `.env.local`      | `VITE_APP_NAME` (the header's name)                                                   |
| `.env.example` / your `.env`            | `COMPOSE_PROJECT_NAME` and the `COMPOSE_POSTGRES_*` database name and user (optional) |
| `backend/.env.example` / `backend/.env` | `POSTGRES_*` to match                                                                 |
| `public/favicon.svg`                    | The icon                                                                              |
| `README.md`, `CLAUDE.md` (first lines)  | What the project is                                                                   |
| `.github/workflows/ci.yml`              | CI's database name and user (`app`) only if you want them to match                    |

Internal names are generic and can stay: the Django project is `config`, the user app is `accounts`, the image is `<COMPOSE_PROJECT_NAME>-backend`, the database defaults to `app`.

## 3. Configure Firebase

1. Create a Firebase project; enable **Authentication > Sign-in method > Google**.
2. Register a **web app**; copy its config into `.env.local` (`VITE_FIREBASE_API_KEY`, `AUTH_DOMAIN`, `PROJECT_ID`, `APP_ID`).
3. **Project settings > Service accounts > Generate new private key**: keep the JSON outside the repository; point `GOOGLE_APPLICATION_CREDENTIALS` at it in `backend/.env`, or copy its fields into the `FIREBASE_*` variables (needed for Docker). Set `FIREBASE_PROJECT_ID`.
4. **Authentication > Settings > Authorized domains**: add `localhost` (for http://localhost:5173, including the Docker setup) and your production domain. Projects created since 28 April 2025 no longer list `localhost` by default, and without it Google sign-in fails with `auth/unauthorized-domain` ([Firebase FAQ](https://firebase.google.com/docs/auth/faq-and-troubleshooting#limit_your_authorized_authentication_domains)). Use a separate development project if production shouldn't allow `localhost`.

## 4. Run it

Follow the README's "Run it locally": database, backend, frontend, then add yourself as a person in admin and sign in.

## 5. Make it yours

- Replace `HomeView`'s content with the first real screen, and add features with [adding-a-feature.md](adding-a-feature.md).
- Decide whether the 15-minute inactivity sign-out suits the project ([auth-and-access.md](auth-and-access.md#sign-in-app)).
- Add deployment for `prod`: build the `backend/` image and the frontend (`pnpm build`, serve `dist/` with the security headers in [security.md](security.md#10-block-xss)), set the production environment from `backend/.env.example` (HTTPS, HSTS, `DJANGO_NUM_PROXIES`, `DJANGO_SHARED_CACHE` with several workers), and run `python manage.py migrate` once per release.
- Install the pre-commit hooks: `pipx install pre-commit && pre-commit install`.
