# Personal Suite

A single-user personal dashboard that runs on your own machine:

- **Finance** – freelance revenue and costs synced from Notion, KPIs and targets, invoices, the quarterly VAT (BTW) overview, invoice upload with Claude extraction, and pushing hours to Simplicate.
- **Drawings** – an Excalidraw canvas with folders and libraries.

There is no login. The app binds to `127.0.0.1` only, so it is reachable from this computer and not from the network.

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

| Variable            | Required | Purpose                                                                   |
| ------------------- | -------- | ------------------------------------------------------------------------- |
| `DATABASE_URL`      | yes      | e.g. `postgresql://postgres:postgres@localhost:5433/personal_suite`       |
| `POSTGRES_PASSWORD` | yes      | Password for the Postgres container; must match the one in `DATABASE_URL` |
| `NOTION_API_KEY`    | no       | Notion integration token for revenue/cost sync                            |
| `ANTHROPIC_API_KEY` | no       | Invoice extraction                                                        |

The Postgres container only listens on `127.0.0.1:5433`, and `docker compose` refuses to start without `POSTGRES_PASSWORD`.

Notion database IDs and Simplicate credentials are stored in the database (set them in the app), not in env.

## Backups

A daily Windows task (`personal-suite-db-backup`, 13:00, runs when the PC is next on if it was off) dumps the database to `backups/auto/`, restores the dump into a throwaway database to prove it works, then keeps the newest 14 dumps plus the newest of each of the last 6 months. Results go to `backups/backup.log`. Docker Desktop must be running.

```bash
bun db:backup           # run a backup now (dump + restore check + pruning)
bun db:backup:verify    # restore the newest dump into a throwaway database and compare row counts
bun db:backup:schedule  # (re)create the daily task; optional time: -At 07:30 via the .ps1 script
```

Set `BACKUP_COPY_DIR` in `.env` (for example a OneDrive folder) to copy each dump to a second location. Without it, backups live on this machine only.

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
├── components/[feature]/  # feature components; components/ui = shadcn
├── lib/api/               # external clients: Notion, Simplicate, Claude
├── lib/db.ts              # Prisma client
├── trpc/routers/          # one router per feature, registered in _app.ts
└── env.ts                 # environment validation
prisma/schema.prisma       # database schema
```
