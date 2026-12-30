# Personal Suite

A single-user personal dashboard. It runs on your own machine and is being moved to Vercel + Neon (see [Deploy to Vercel](#deploy-to-vercel)):

- **Hours** – register hours and kilometres per client and service, from a phone or desktop.
- **Finance** – freelance revenue from those hours, invoices made from hour entries, KPIs and targets, the quarterly VAT (BTW) overview, costs synced from Notion, cost invoice upload with Claude extraction, and pushing hours to Simplicate.
- **Drawings** – an Excalidraw canvas with folders and libraries.

Every page and API call requires a Google sign-in with the one account in `AUTH_ALLOWED_EMAIL`; any other Google account is refused. Locally the app binds to `127.0.0.1` only, so it is reachable from this computer and not from the network.

## Stack

Next.js (App Router) · React · TypeScript · tRPC + React Query · Prisma (PostgreSQL via `@prisma/adapter-pg`) · Tailwind CSS + shadcn/ui · Vitest · Playwright

## Running it

```bash
./start.sh
```

This starts Docker Desktop if needed, brings up the Postgres container (`personal-suite-db`, host port **5433**), and runs the dev server on the first free port from **3088**, then opens it in the browser.

Manually:

```bash
docker compose up -d
bun install --minimum-release-age=172800          # also runs prisma generate
bun dev              # http://127.0.0.1:3000
```

## Configuration

`.env` in the project root:

| Variable              | Required | Purpose                                                                                  |
| --------------------- | -------- | ---------------------------------------------------------------------------------------- |
| `DATABASE_URL`        | yes      | e.g. `postgresql://postgres:postgres@localhost:5433/personal_suite`                      |
| `DIRECT_DATABASE_URL` | no       | Direct (non-pooled) URL used only by `bun db:migrate`; defaults to `DATABASE_URL`        |
| `POSTGRES_PASSWORD`   | yes      | Password for the Postgres container; must match the one in `DATABASE_URL`                |
| `NOTION_API_KEY`      | no       | Notion integration token for the cost sync                                               |
| `ANTHROPIC_API_KEY`   | no       | Invoice extraction                                                                       |
| `BETTER_AUTH_SECRET`  | prod     | Signs and encrypts the session cookie; 32+ random characters (`openssl rand -base64 32`) |
| `BETTER_AUTH_URL`     | prod     | The app's URL, e.g. `http://localhost:3088`; must match the Google redirect URI          |
| `AUTH_GOOGLE_ID`      | prod     | Google OAuth client ID                                                                   |
| `AUTH_GOOGLE_SECRET`  | prod     | Google OAuth client secret                                                               |
| `AUTH_ALLOWED_EMAIL`  | prod     | The only Google account allowed in, e.g. `bramschonenberg@gmail.com`                     |

The Postgres container only listens on `127.0.0.1:5433`, and `docker compose` refuses to start without `POSTGRES_PASSWORD`.

"prod" means required for `next build` / `next start`; in dev the app starts without them, but nobody can sign in until they are set.

### Google sign-in

1. In the [Google Cloud console](https://console.cloud.google.com/apis/credentials), create an OAuth client ID of type **Web application**.
2. Add `http://localhost:3088` as an authorized JavaScript origin and `http://localhost:3088/api/auth/callback/google` as an authorized redirect URI (use your `BETTER_AUTH_URL` if it differs).
3. Put the client ID and secret in `AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET`, and set `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` and `AUTH_ALLOWED_EMAIL`.

Sessions live only in a signed, encrypted cookie (7 days); nothing is stored in the database. Google needs the exact redirect URI, so sign-in only works on port 3088: `start.sh` warns when that port is taken.

Notion database IDs and Simplicate credentials are stored in the database (set them in the app), not in env.

## Deploy to Vercel

The app can run on Vercel (Hobby plan, production only) against a hosted Postgres (Neon; the project was created with the `neon` CLI in `aws-eu-central-1`, next to the Frankfurt functions). Sign-in works the same way, so Google needs the production redirect URI.

**Environment variables** (Project Settings → Environment Variables, Production only):

| Variable                                                       | Value                                                                             |
| -------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `DATABASE_URL`                                                 | Neon **pooled** connection string (host contains `-pooler`)                       |
| `DIRECT_DATABASE_URL`                                          | Neon **direct** connection string; only used when you run migrations from your PC |
| `BETTER_AUTH_SECRET`                                           | A new secret for production (`openssl rand -base64 32`), not the local one        |
| `BETTER_AUTH_URL`                                              | `https://<your-domain>`, exactly the address you sign in on                       |
| `AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET` / `AUTH_ALLOWED_EMAIL` | Same as local                                                                     |
| `NOTION_API_KEY`, `ANTHROPIC_API_KEY`                          | Same as local                                                                     |

Use `sslmode=verify-full` in both URLs: the `pg` driver already treats `require` as `verify-full`, but warns about it on every start. A build fails if an auth variable is missing. Google needs `https://<your-domain>/api/auth/callback/google` as an authorized redirect URI (and `https://<your-domain>` as JavaScript origin). Because redirect URIs are fixed, preview deployments can't sign in: turn them off (Settings → Git) and deploy from `main` only.

**Migrations** never run during a deploy. Run them from your PC with the direct URL, before deploying code that needs them:

```bash
DIRECT_DATABASE_URL="<neon direct url>" bun db:migrate
DIRECT_DATABASE_URL="<neon direct url>" bun db:migrate:status
```

**Limits to know about** (re-check against the [Vercel limits page](https://vercel.com/docs/limits) when upgrading):

- Request bodies are capped at 4.5 MB, so invoice uploads are limited to **3 MB** per file. A single Drawing save over 4.5 MB would fail too.
- The tRPC route sets `maxDuration = 60` seconds (Claude invoice parsing, Notion and Simplicate syncs). A sync that needs longer needs a higher plan or batching.
- The database pool is capped at 5 connections per function instance.
- The Hobby plan is for non-commercial use.

## Backups

A daily Windows task (`personal-suite-db-backup`, 13:00, runs when the PC is next on if it was off) dumps the database to `backups/auto/`, restores the dump into a throwaway database to prove it works, then keeps the newest 14 dumps plus the newest of each of the last 6 months. Results go to `backups/backup.log`. Docker Desktop must be running.

```bash
bun db:backup           # run a backup now (dump + restore check + pruning)
bun db:backup:verify    # restore the newest dump into a throwaway database and compare row counts
bun db:backup:schedule  # (re)create the daily task; optional time: -At 07:30 via the .ps1 script
```

Set `BACKUP_COPY_DIR` in `.env` (for example a OneDrive folder) to copy each dump to a second location (hosted dumps go to its `hosted` subfolder). Without it, backups live on this machine only.

### Hosted database

Once the app runs on the hosted database, back that up instead of the local one. Put the Neon **direct** URL in `.env` as `HOSTED_DATABASE_URL`, then:

```bash
bun db:backup:hosted         # dump the hosted database to backups/hosted + restore check + pruning
bun db:backup:hosted:verify  # restore check of the newest hosted dump
powershell -ExecutionPolicy Bypass -File scripts/schedule-backup.ps1 -Hosted -At 13:30   # daily task personal-suite-db-backup-hosted
```

The dump runs in a throwaway `postgres:16-alpine` container (the URL is passed by name, never on a command line) and the restore check runs in the local `personal-suite-db` container, so Docker Desktop must be running. Neon adds a `pg_attver` column option that plain Postgres rejects; the restore check strips those lines, and a real restore needs the same (`pg_restore --no-owner -f - <file> | grep -Ev '^ALTER TABLE ONLY .* SET \(pg_attver=[0-9]+\);$' | psql <empty database url>`). Retention is the same as for local dumps. Neon also keeps its own point-in-time history (currently only 6 hours on this project), so these dumps are the real backup. Stop the local `personal-suite-db-backup` task (`Unregister-ScheduledTask personal-suite-db-backup -Confirm:$false`) when you stop using the local database.

To restore: `docker exec -i personal-suite-db pg_restore -U postgres -d <empty database> --exit-on-error < backups/auto/<file>.dump`.

## Scripts

```bash
bun dev                # dev server (127.0.0.1)
bun run build          # production build
bun start              # production server (127.0.0.1)

bun run lint           # ESLint
bun run type-check     # TypeScript
bun run format:check   # Prettier
bun run test:run       # unit tests (Vitest)
bun run test:e2e       # E2E tests (Playwright; builds and starts on port 3088)

bun db:generate        # regenerate the Prisma client (src/generated/prisma)
bun db:migration:new <name>  # write the SQL for a schema change, without applying it
bun db:migrate         # apply pending migrations (prisma migrate deploy)
bun db:migrate:status  # list applied/pending migrations
bun db:studio          # Prisma Studio
```

Schema changes: edit `prisma/schema.prisma`, run `bun db:migration:new <name>`, review the SQL in `prisma/migrations/`, then `bun db:migrate` and `bun db:generate`. Don't use `prisma db push` or `prisma migrate dev`: they can drop data.

## Project layout

```
src/
├── app/(dashboard)/       # pages: home, finance, drawings
├── app/api/trpc/          # tRPC route handler
├── app/api/auth/          # Better Auth (Google sign-in) route handler
├── app/login/             # sign-in page
├── lib/auth.ts            # auth config + the allowed-account check
├── proxy.ts               # redirects signed-out requests to /login
├── components/[feature]/  # feature components; components/ui = shadcn
├── lib/api/               # external clients: Notion, Simplicate, Claude
├── lib/db.ts              # Prisma client
├── trpc/routers/          # one router per feature, registered in _app.ts
└── env.ts                 # environment validation
prisma/schema.prisma       # database schema
```
