# Step 2: Google login, one allowed account

## Goal
Before the app goes online, every page and every tRPC call requires a Google sign-in as `bramschonenberg@gmail.com`. Every other account is refused. Data ownership stays unchanged: all data keeps belonging to `default-user`.

## Approach
- **Library:** Better Auth (`better-auth` 1.7.x, pinned exact version) in *stateless* mode. With no database configured, the session lives in a signed and encrypted cookie, so there is no Prisma migration and no new tables. The only provider is Google (`socialProviders.google`, scopes `openid email profile`).
- **The real guard is server-side:** `getAllowedSession(headers)` returns a session only when `user.email === AUTH_ALLOWED_EMAIL` (case-insensitive) and `emailVerified` is true. It's used in:
  - the tRPC `protectedProcedure`, which throws `UNAUTHORIZED` otherwise (both the API route and server-side prefetch go through it);
  - the `(dashboard)` layout, which redirects to `/login` otherwise (the data access layer pattern from the Next 16 auth guide).
- **Proxy (`src/proxy.ts`, Next 16 name for middleware):** only an optimistic cookie check (`getSessionCookie`), redirecting to `/login`. No database or crypto there, as the docs advise. Excluded: `/login`, `/api/auth/*`, `_next/*`, icons.
- **Login page:** `/login` with a "Sign in with Google" button and a clear message when the wrong account was used, plus a sign-out item in the sidebar.
- **Env (`src/env.ts`, required in production, optional in dev/test):** `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`, `AUTH_ALLOWED_EMAIL`. Missing auth env in dev gives a clear error on `/login`. **There is no runtime bypass flag:** the e2e tests sign in with real signed cookies.

## Files
- `package.json`, `bun.lock`: add `better-auth` (`bun add --exact`, with the minimum release age flag the README uses)
- `src/env.ts`: the 5 variables above
- `src/lib/auth.ts` (new): `auth` config + `getAllowedSession` + `isAllowedUser`
- `src/lib/auth-client.ts` (new): `createAuthClient` for `signIn.social` / `signOut`
- `src/app/api/auth/[...all]/route.ts` (new): Better Auth handler
- `src/proxy.ts` (new): cookie check + redirect
- `src/trpc/init.ts`: `createTRPCContext` reads request headers and adds `session`; `protectedProcedure` enforces the allowed session
- `src/app/api/trpc/[trpc]/route.ts`, `src/trpc/server.tsx`: pass headers into the context
- `src/app/(dashboard)/layout.tsx`: server check + redirect
- `src/app/login/page.tsx` (new), sidebar component: sign-out
- `__tests__/trpc/init.test.ts` (update), `__tests__/lib/auth.test.ts` (new): allowed email / other email / unverified / no session
- `playwright.config.ts`: the webServer gets a test-only env (`BETTER_AUTH_SECRET=e2e-only-…`, `BETTER_AUTH_URL=http://localhost:3088`, `AUTH_ALLOWED_EMAIL=e2e-allowed@example.test`, dummy Google ID/secret). Projects:
  - `setup` (`tests/auth.setup.ts`)
  - `signed-in` (depends on `setup`, `storageState: playwright/.auth/allowed.json`): runs the existing `homepage.spec.ts` + `api.spec.ts` unchanged
  - `signed-out` (depends on `setup`, no default storage state): runs `signed-out.spec.ts` + `wrong-account.spec.ts`
- `tests/auth.setup.ts` (new): builds the same cookies Better Auth's stateless sign-in sets, using Better Auth's own helpers. From the 1.7.32 source, `setSessionCookie` → `ctx.setSignedCookie(session_token)` + `setCookieCache` → `symmetricEncodeJWT(sessionData, secret, "better-auth-session", maxAge)` for the `jwe` strategy.
  - It uses the exported `better-auth/crypto` helpers and the signed-cookie serializer from `better-call`, checked again against the installed version during implementation.
  - Cookie names come from `getCookies(options)` (`better-auth/cookies`), not hard-coded.
  - It writes `allowed.json` (email `AUTH_ALLOWED_EMAIL`, `emailVerified: true`) and `other.json` (email `someone-else@example.test`, verified).
  - **Self-check:** setup calls `GET /api/auth/get-session` with each state and fails unless that email comes back. That proves each cookie is a valid session, so the wrong-account test can't pass just because a cookie was malformed.
- `tests/signed-out.spec.ts` (new): `/` and `/finance` redirect to `/login`; `GET /api/trpc/costs.connection.get` → 401; `/login` renders with no console errors
- `tests/wrong-account.spec.ts` (new, uses `other.json`): `get-session` returns the other email (a valid session), yet `/` and `/finance` end on `/login` and the tRPC call returns 401. This proves the server-side allowlist, not just the proxy's cookie check.
- `.gitignore`: `playwright/.auth/`
- `README.md`: env table + Google OAuth setup; drop the "no login" line

## Risks
- **Redirect URI vs port:** `start.sh` picks the first free port from 3088. Google needs an exact redirect URI, so `BETTER_AUTH_URL=http://localhost:3088` only works when 3088 is free. `start.sh` will warn when it falls back to another port.
- **Cookie size:** stateless mode keeps provider data in the cookie, which is why only minimal scopes are requested.
- **Test cookies depend on Better Auth internals:** if an upgrade changes the cookie format, the setup's `get-session` self-check fails loudly instead of silently passing.
- **Locked out:** if the env is wrong, nobody gets in, but local dev can still be fixed by editing `.env.local`. Nothing is stored server-side.
- **The real Google sign-in can't be tested by me:** it needs your account and the OAuth client. Everything else is covered by e2e tests.

## Verification
- `npm run lint`, `npm run type-check`, `npm run format:check`, `npm run test`
- `npx playwright test`: the `setup`, `signed-in` (existing homepage + api specs, unchanged) and `signed-out` (signed-out + wrong-account specs) projects all pass
- Manual by you: sign in with bramschonenberg@gmail.com → Finance loads; sign in with another Google account → refused

## Steps
1. Add `better-auth` with an exact pinned version via `bun add --exact`, respecting the minimum release age.
2. Add the 5 auth variables to `src/env.ts` (required in production) and to the README env table, with the Google OAuth setup steps.
3. Create `src/lib/auth.ts` (stateless config, Google provider, `getAllowedSession`, `isAllowedUser`) and `src/lib/auth-client.ts`.
4. Create `src/app/api/auth/[...all]/route.ts` with the Better Auth handler.
5. Pass request headers into `createTRPCContext` from the tRPC route and `src/trpc/server.tsx`, and make `protectedProcedure` throw `UNAUTHORIZED` without an allowed session.
6. Add the server-side session check with a redirect to `/login` in `src/app/(dashboard)/layout.tsx`.
7. Create `src/proxy.ts` with the optimistic session-cookie check and matcher exclusions.
8. Create `src/app/login/page.tsx` (Google button, wrong-account message) and add sign-out to the sidebar.
9. Make `start.sh` warn when it can't use port 3088.
10. Update `__tests__/trpc/init.test.ts` and add `__tests__/lib/auth.test.ts` covering allowed, other email, unverified and no session.
11. Add `tests/auth.setup.ts`, which writes `allowed.json` and `other.json` storage states using Better Auth's own cookie and signing helpers, and fails unless `get-session` returns each email.
12. Restructure `playwright.config.ts` into `setup`, `signed-in` and `signed-out` projects with a test-only auth env on the webServer, and ignore `playwright/.auth/` in git.
13. Keep `tests/homepage.spec.ts` and `tests/api.spec.ts` unchanged, running in the `signed-in` project.
14. Add `tests/signed-out.spec.ts` (redirect of `/` and `/finance`, tRPC 401, `/login` without console errors) and `tests/wrong-account.spec.ts` (valid other-email session: redirect + tRPC 401).
15. Run lint, type-check, format check, unit tests and `npx playwright test`, with all three Playwright projects passing.
