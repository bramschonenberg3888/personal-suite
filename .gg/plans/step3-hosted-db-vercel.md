# Step 3: hosted database and Vercel deploy

## Status (updated 2026-12-28)

**Steps 1-13 done. Step 14 (Google) is blocked on the user. Steps 15-16 not started. Nothing is deployed yet.**

Why this plan exists: the app started local-only (no login, Docker Postgres, `127.0.0.1`). The bigger goal is to make the app the source of truth with Notion cut out and hours registered in the app (see `pivot-app-as-source-of-truth.md`), which needs it online: login first (step 2), then a hosted database and host (this plan).

Done, with deviations from the plan:

- Steps 1-7: `@vercel/functions@4.0.6`, capped pool plus `attachDatabasePool` on Vercel, optional `DIRECT_DATABASE_URL`, 3 MB invoice limit, `maxDuration = 60`, README deploy section. Lint, type-check, format, vitest (215) and Playwright (21) pass.
- Step 8: the user chose the **Neon CLI** over the Marketplace; project `damp-dawn-99176905` (eu-central-1, PG16). Its history retention is only 6 h.
- Steps 9-10: Neon already held an identical copy (checksums and row counts matched over 11 tables), so no restore was run. A fresh local dump is in `backups/pre-neon-cutover-*.dump` (gitignored). `prisma migrate status`: up to date (3 migrations).
- Step 11: verified on the pooled URL (reads, both syncs, drawing create/delete); interactive transactions work through the adapter, so no fallback to the direct URL is needed.
- Step 12: `--hosted` backup mode, `scripts/backup-helpers.mjs`, `bun db:backup:hosted[:verify]`, scheduled task `personal-suite-db-backup-hosted` (13:30). The restore check strips Neon's `pg_attver` options. The local task is unchanged.
- Step 13: done with the Vercel CLI (project, region fra1, previews off, Next.js, Node 24.x, six Production env vars). Domain is `personal-suite-eight.vercel.app` because the plain name was taken.

Left:

- **Step 14 (user):** in the Google console add JS origin `https://personal-suite-eight.vercel.app` and redirect URI `https://personal-suite-eight.vercel.app/api/auth/callback/google`; put `AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET` in `.env`; choose `AUTH_ALLOWED_EMAIL` (proposed `bramschonenberg@gmail.com`).
- Then copy those three into Vercel Production (`--sensitive`, never printed), **step 15** `vercel deploy --prod`, run the production checks, **step 16** re-check the Vercel limits and record the result in the README.
- Afterwards: cut over local `DATABASE_URL` to Neon (refresh the Neon data first if local changed) and unregister the local backup task when the local DB is retired.

## Goal
Run the app on Vercel against a hosted Postgres, behind the Google sign-in from step 2, with the current data moved over and backups still working. The invoice workflow is not part of this plan.

## Assumptions (change any of them)
- **Database host:** Neon, added through the Vercel Marketplace (Vercel Postgres is retired). It is plain Postgres, so Prisma, the `pg` driver and the existing migrations (`0_init`, `1_money_decimal`, `2_drop_unused_tables`) work unchanged. Supabase would also work; only the connection strings differ.
- **Vercel plan:** Hobby (personal use). The function limits below are what I found in search results and I couldn't read the docs pages, so the first deploy re-checks them.
- **Deploys:** Production only, from `main` on `github.com/bramschonenberg3888/personal-suite`. Preview deployments can't sign in (Google needs fixed redirect URIs), so they are turned off.
- **Domain:** the default `*.vercel.app` URL until you pick a custom one. `BETTER_AUTH_URL` and the Google redirect URI use whichever you choose.
- **Local Docker database:** stays running and untouched until the hosted copy is verified. Cutover is a dump and restore, not a live sync.
- **Migrations:** run by hand from your PC (`bun db:migrate` with the direct URL), never inside the Vercel build, so a deploy can't change the database by accident.

## Findings
- `src/lib/db.ts` builds a `pg` `Pool` with no size limit and no SSL or serverless handling. On Vercel every function instance would open its own pool. Neon needs the **pooled** URL for the app and the **direct** URL for migrations.
- `prisma.config.ts` reads only `DATABASE_URL`, so `prisma migrate deploy` would use the pooled URL. It needs a separate direct URL.
- `src/env.ts` requires the five auth variables when `NODE_ENV=production`, which is the case in every Vercel build. A missing variable fails the build, which is the safe direction.
- Vercel's default request body limit is **4.5 MB**. `invoice-upload.parse` accepts up to ~7 MB of base64 (a 5 MB file), and `serverActions.bodySizeLimit` is 10 MB. Files over about 3 MB would fail with a Vercel error before reaching tRPC.
- Long calls (Claude invoice parsing, Notion and Simplicate syncs) need an explicit `maxDuration` so they aren't cut off. The tRPC route is `src/app/api/trpc/[trpc]/route.ts`.
- `src/generated/prisma` is gitignored; `postinstall: prisma generate` rebuilds it on Vercel, so nothing extra is needed.
- `scripts/backup-db.mjs` dumps through `docker exec personal-suite-db`, so it only covers the local database. After cutover it would keep backing up a stale copy.
- Drawings store Excalidraw JSON in the database. A single save over 4.5 MB would fail on Vercel. Unlikely, so it is a documented risk, not a fix.
- `.vercel` is already gitignored. No `vercel.json` exists and none is needed.

## Approach
1. **Code changes (small, tested locally first):**
   - `src/lib/db.ts`: cap the pool (`max: 5`), and on Vercel call `attachDatabasePool` from `@vercel/functions` so idle connections are released before a function is suspended. Local behaviour stays the same. New dependency `@vercel/functions`, pinned to an exact version I verify exists first.
   - `prisma.config.ts`: use `DIRECT_DATABASE_URL ?? DATABASE_URL`. Add `DIRECT_DATABASE_URL` as an optional variable in `src/env.ts` and the README table.
   - `invoice-upload.ts` and the upload UI: lower the limit to a 3 MB file (about 4 MB of base64, under Vercel's 4.5 MB) and show a clear error. Update the existing size test.
   - `maxDuration` on the tRPC route handler, set to 60 s (the Hobby limit I could confirm).
   - README: Vercel deploy section, with the env var list, redirect URI and migration command.
2. **Hosted database:** create the Neon database in the same region as the Vercel functions (Europe), copy the pooled and direct URLs into `.env.production.local`-style local scratch values and Vercel env vars, never into git.
3. **Data cutover:** take a fresh `pg_dump -Fc` from the local container, restore it into Neon with `pg_restore` using the direct URL, run `prisma migrate status` against Neon (must say up to date), then compare row counts per table between local and Neon.
4. **Backups after cutover:** extend `scripts/backup-db.mjs` with a mode that dumps the hosted database (using a throwaway `postgres` client container whose version is at least the server's), keeps the restore check and the retention, and keep the Windows scheduled task. Also note Neon's own point-in-time restore window in the README, but don't rely on it alone.
5. **Vercel project:** import the GitHub repo, set the env vars (all auth variables, `DATABASE_URL` pooled, `DIRECT_DATABASE_URL`, `NOTION_API_KEY`, `ANTHROPIC_API_KEY`), a **new** `BETTER_AUTH_SECRET` (not the local one), disable preview deployments.
6. **Google:** add `https://<domain>/api/auth/callback/google` to the OAuth client (needs your Google login; listed as your step).
7. **Deploy and check:** deploy to production, test sign-in with the allowed and a different account, then Finance, a Notion sync, an invoice upload, and Drawings.

## Risks
- Pooled connections and Prisma: transactions in `sync.ts` use interactive transactions, which work on Neon's pooler in transaction mode only through a driver adapter. I verify this on the copy before cutover; fallback is to point the app at the direct URL.
- Notion and Simplicate syncs may exceed the function limit on large databases. The 60 s limit is checked on the first real sync; if too short, the fix is Pro or splitting the sync into batches (a separate plan).
- Cutover window: changes made locally after the dump are lost. I do the dump right before the restore, and you stop using the local app in between.
- Hobby terms are for non-commercial use. If this is used for client billing, Pro may be required.
- Previews can't sign in, so UI review happens locally.

## Verification
- Local: `npm run lint`, `npm run type-check`, `npm run format:check`, `npx vitest run`, `npx playwright test` (port 3088 free), `npm run build` with the five auth variables set.
- Database: per-table row counts equal between local and Neon; `prisma migrate status` up to date; a restore check from the new hosted backup passes.
- Production: signed-out `curl -I` of the site returns a redirect to `/login`; `/api/trpc/costs.connection.get` returns 401; real sign-in works; the wrong account is refused.

## Steps
1. Verify `@vercel/functions` exists on npm and pick an exact version; add it with the project's package manager (bun, with a minimum release age), pinned.
2. Update `src/lib/db.ts` to cap the pool and call `attachDatabasePool` on Vercel; add a unit test that the pool is created with the cap.
3. Add optional `DIRECT_DATABASE_URL` to `src/env.ts` and `__tests__/env.test.ts`, and make `prisma.config.ts` use `DIRECT_DATABASE_URL ?? DATABASE_URL`.
4. Lower the invoice upload limit to a 3 MB file in `src/trpc/routers/invoice-upload.ts` and the upload component, with a clear error message, and update `__tests__/trpc/invoice-upload.test.ts`.
5. Export `maxDuration = 60` from `src/app/api/trpc/[trpc]/route.ts`.
6. Run lint, type-check, format check, unit tests, Playwright and a production build with the five auth variables set; all must pass.
7. Write the README "Deploy to Vercel" section covering env vars, redirect URI, the migration command and Hobby limits.
8. Ask you to create the Neon database through the Vercel Marketplace and give me the direct URL through `.env` (I never print it).
9. Take a fresh `pg_dump -Fc` of the local database to `backups/`, show you the restore command, and after your go-ahead run `pg_restore` into Neon with the direct URL.
10. Run `prisma migrate status` against Neon and compare per-table row counts with the local database; stop if anything differs.
11. Run the app locally against Neon's pooled URL on a spare port and check Finance, a sync (Notion costs) and Drawings, including the transaction-based sync.
12. Extend `scripts/backup-db.mjs` with a hosted-database mode, add tests for any new pure helpers, run `bun db:backup` against Neon and `bun db:backup:verify`, and update the README backup section.
13. Ask you to create the Vercel project from the GitHub repo, set the environment variables and disable preview deployments (I list each variable; you paste the secrets).
14. Ask you to add the production redirect URI to the Google OAuth client.
15. Deploy to production and run the production checks: redirect to `/login` when signed out, 401 from tRPC, real sign-in, wrong-account refusal, Finance, a sync, an invoice upload and Drawings.
16. Re-check the Vercel function limits against the live docs and the first real sync; record the result in the README and report anything that needs Pro.
