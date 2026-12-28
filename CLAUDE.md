<!-- gg:init:start -->

# personal-suite

Single-user personal dashboard: freelance revenue/costs synced from Notion (pushed on to Simplicate as hours) and an Excalidraw canvas. Behind a Google sign-in for one account. Locally it binds to `127.0.0.1` only (`-H 127.0.0.1` in the `dev`/`start` scripts); the production target is Vercel + Neon (see **Hosting** below).

## What each tRPC router owns

- `revenue` — Notion time entries → `RevenueEntry`, KPIs, targets, projections
- `costs` — Notion cost entries → `CostEntry` with VAT-per-quarter sections
- `invoiceUpload` — PDF/image → Claude structured extraction → Notion + local `CostEntry`
- `simplicate` — pulls projects/services/employees, pushes revenue entries as hours + mileage
- `drawing` — Excalidraw scenes, folders, embedded files, libraries

Pages are client components calling tRPC; there are no server-component DB reads.

**tRPC client usage** (`@trpc/tanstack-react-query`): get `const trpc = useTRPC()` from `@/trpc/client` inside a component, then `useQuery(trpc.x.y.queryOptions(input, opts))` / `useMutation(trpc.x.y.mutationOptions({...}))`. Invalidate with `queryClient.invalidateQueries(trpc.x.pathFilter())` (router/procedure) or `.queryFilter(input)`. There is no module-level `trpc` object.

## Gotchas / invariants

- **Backups:** a daily Windows task (`personal-suite-db-backup`) runs `scripts/backup-db.mjs`: dump → restore into a throwaway DB → compare row counts → prune (14 newest + one per month for 6 months). Dumps live in `backups/auto/` (gitignored), log in `backups/backup.log`. `bun db:backup` / `db:backup:verify` / `db:backup:schedule`. The script only ever drops `personal_suite_restore_check`.
- **Hosted backups:** a second task `personal-suite-db-backup-hosted` (13:30) runs the same script with `--hosted` (`bun db:backup:hosted` / `db:backup:hosted:verify`, `schedule-backup.ps1 -Hosted`). It dumps Neon via `HOSTED_DATABASE_URL` (the **direct** URL, `.env` only) in a throwaway `postgres:16-alpine` container into `backups/hosted/`, and restore-checks in the local container. Neon adds a `pg_attver` column option plain Postgres rejects, so the check strips those lines (`scripts/backup-helpers.mjs`). Neon's own history on this project is only 6 hours, so these dumps are the real backup. Docker Desktop must be running.
- **Status colours** are semantic tokens (`text-success`, `bg-warning/10`, `border-destructive/30`, `text-info`); never use palette classes like `text-green-600`. Chart fills may stay hex for categorical palettes, but the main series uses `var(--primary)` so charts follow the theme accent. `TabsList variant="line"` is the underlined sub-navigation style; the default is a pill group. Chart tooltip styles use `var(--card)`, not `hsl(var(--card))` (the theme variables are oklch).

- **Auth is Google-only, one allowed account** (Better Auth, stateless: the session lives in a signed, encrypted cookie, no auth tables). The real guard is server-side: `getAllowedSession` (`src/lib/auth.ts`) requires `user.email === AUTH_ALLOWED_EMAIL` and a verified email; it is used by `protectedProcedure` (UNAUTHORIZED otherwise) and the `(dashboard)` layout (redirect to `/login`). `src/proxy.ts` is only an optimistic cookie check. All data still belongs to `DEFAULT_USER_ID = 'default-user'`. There is no runtime auth bypass; e2e tests sign in with real signed cookies (`tests/auth.setup.ts`). Auth env vars are required when `NODE_ENV=production`, so a build without them fails.
- **Schema changes go through migrations, never `db push` / `migrate dev`.** Edit `schema.prisma` → `bun db:migration:new <name>` (writes SQL, doesn't apply) → review → `bun db:migrate` (`migrate deploy`) → `bun db:generate`.
- **Money columns are `Decimal(12,2)`.** Sum with `sumDecimal`/`toDecimal`, write with `toCents` (rounds half-up from a float's decimal form), and convert with `toNumber`/`moneyToNumbers` at router output — the UI only sees numbers (`src/lib/finance/money.ts`).
- **Notion sync refuses mass deletes** (`src/lib/finance/sync.ts`): 0 entries from Notion with local rows, or >20% deletes, throws `CONFLICT` unless `force`; the UI asks before retrying with force.
- **Notion uses API `2025-09-03`**: rows/schema live on the database's first data source (`getDataSourceId` in `src/lib/api/notion.ts`, cached).
- **Prisma client is generated to `src/generated/prisma`** (custom `output`). Import `@/generated/prisma/client`, never `@prisma/client`. Run `bun db:generate` after any schema edit or types silently go stale.
- **`schema.prisma` has no `datasource.url`** — `prisma.config.ts` injects it from `.env` via `dotenv/config`. Prisma CLI commands fail unless `DATABASE_URL` is in `.env`.
- **Local Postgres runs on host port 5433** (compose maps `5433:5432`, container `personal-suite-db`), so the local `DATABASE_URL` is not the default 5432. Local `.env` keeps pointing at it until cutover to Neon.
- **Runtime uses the `PrismaPg` adapter over a `pg` Pool** (`src/lib/db.ts`), reading `process.env.DATABASE_URL` directly, bypassing `src/env.ts`. The pool is capped at 5 and, only when `process.env.VERCEL` is set, registered with `attachDatabasePool` (`@vercel/functions`).
- **Migrations use `DIRECT_DATABASE_URL ?? DATABASE_URL`** (`prisma.config.ts`). On Neon `DATABASE_URL` is the **pooled** URL and `DIRECT_DATABASE_URL` the direct one; migrations are run by hand from the PC, never in the Vercel build. Use `sslmode=verify-full` in both.
- **`SKIP_ENV_VALIDATION` is checked with `!!`** — `'0'` or `'false'` still skip validation. And `emptyStringAsUndefined: true` means `DATABASE_URL=` counts as missing and fails the build.
- **Playwright builds and starts production itself** (`npm run build && npm run start` on port **3088**, 120s timeout). E2E is slow and will not attach to a running `bun dev` on 3000.
- **Vitest inlines `zod`** (`server.deps.inline`) for ESM interop; changing zod version/config breaks unit tests before any app code does.
- **The 1-second `setTimeout` between Simplicate pushes is deliberate rate-limiting** (`src/lib/api/simplicate.ts`, `routers/simplicate.ts`) — removing it causes 429s mid-sync.
- **Invoice uploads are capped at 3 MB per file** (`MAX_FILE_SIZE_MB` in `routers/invoice-upload.ts`, shared with the UI): they are base64 in a tRPC call and Vercel rejects request bodies over 4.5 MB. `serverActions.bodySizeLimit` in `next.config.ts` stays 10mb but is not the binding limit. A single Drawing save over 4.5 MB would also fail on Vercel (documented risk, no fix). The tRPC route sets `maxDuration = 60` (Hobby limit).
- **Credentials live in the DB, not env**: `NotionConnection` (database IDs) and `SimplicateConnection` (apiKey/apiSecret/employeeId). Besides the auth and database variables, only `NOTION_API_KEY` and `ANTHROPIC_API_KEY` are env vars, both optional.
- **`bunx eslint . --fix` runs on pre-commit** (husky), so files can change during commit.
- Folder path traversal in `drawing` stops at 50 levels to guard corrupted `parentId` chains; deleting a folder cascades subfolders but sets drawings' `folderId` to null.

## Placement

Routers → `src/trpc/routers/` (one per feature, registered in `_app.ts`); external clients → `src/lib/api/` (one per service); components → `src/components/[feature]/`. Features are independently editable; coordinate edits to `_app.ts`, `prisma/schema.prisma`, `src/components/layout/`.

<!-- gg:init:end -->

## Direction: the app becomes the source of truth

The main pivot (full detail and open questions in `.gg/plans/pivot-app-as-source-of-truth.md`): the app, not Notion, is the system of record for everything. Notion is only a way to register hours, which are sent to the app; everything else happens in the app. Open: whether to cut Notion out completely and log hours in the app itself (phone-friendly). Decided: Neon as the database, Google sign-in, invoices kept in a predefined folder on the user's PC (path to be defined), imported by a manual push from desktop. Open tension: a hosted app can't read a local folder, so that step needs a local component.

**The code below still describes the pre-pivot state** (Notion sync mirrors Notion and may delete local rows; invoice upload writes to Notion). Don't build new features on the assumption that Notion stays authoritative, and don't change the sync or invoice flow without a plan.

## Hosting (needed for the pivot: Vercel + Neon)

The app began as a local-only tool (no login, Docker Postgres, `127.0.0.1`). Hosting is a prerequisite of the pivot, production only: **Google login (step 2) → Neon Postgres + Vercel Hobby (step 3)**. Plans with full reasoning, steps and risks: `.gg/plans/step2-google-login.md`, `.gg/plans/step3-hosted-db-vercel.md` (its **Status** section is the source of truth for what is done and what is left).

- **Neon:** project `damp-dawn-99176905` (`personal-suite`, aws-eu-central-1, PG16, DB `personal_suite`, role `personal_suite_owner`). Holds a verified copy of the local data (12 tables, 599 rows; per-table checksums matched). Managed with the `neon` CLI.
- **Vercel:** project `personal-suite` (`prj_Zu5QJUkDkOa5XnANicWQOu6jFBZW`, team `brams-projects-5d45f018`, linked in `.vercel/`, gitignored). Domain `personal-suite-eight.vercel.app`. Functions in `fra1`, Next.js preset, Node 24.x, **preview deployments off** (Google needs fixed redirect URIs). Project settings the CLI can't set were changed through the REST API with the CLI token.
- **Production env vars** are set (sensitive, Production only): `DATABASE_URL`, `DIRECT_DATABASE_URL`, `BETTER_AUTH_SECRET` (new, not the local one), `BETTER_AUTH_URL`, `NOTION_API_KEY`, `ANTHROPIC_API_KEY`. **Missing:** `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`, `AUTH_ALLOWED_EMAIL` (not in any local env file; the user supplies them).
- **Local env names:** `.env` has `NEON_DATABASE_URL` (pooled) and `HOSTED_DATABASE_URL` (direct). `.env.local` is written by `vercel link` (OIDC token); never commit it.
- **Not deployed yet.** Next: the user adds the Google redirect URI and credentials, then copy the three vars into Vercel (`printf '%s' "$val" | vercel env add NAME production --sensitive --force`, never print them), `vercel deploy --prod`, run the production checks and re-check the Vercel limits.
- **Cutover:** until then local `.env` `DATABASE_URL` still points at Docker, and the Neon copy goes stale as local data changes. Redo a dump/restore (or just point the app at Neon) right before cutover.
- Never print Neon URLs, Google secrets or `BETTER_AUTH_SECRET`; pipe them via env or stdin.

## Design System (neutral greyscale + blue accent, Geist)

Same visual system as the Synkr project (`../synkr`): tokens live in `src/app/globals.css`, radius 0.625rem, Geist font, tabular numbers on `body`, theme follows the system by default. Page titles use `PageHeader` (`src/components/layout/page-header.tsx`); the shell is `app-shell.tsx` + `sidebar.tsx`. The drawing editor relies on `-m-6` matching the shell's `p-6`.

**Use shadcn/ui components.** Install: `npx shadcn@latest add [component-name]`

**Semantic Tailwind classes only:**

| Use                     | Not               |
| ----------------------- | ----------------- |
| `bg-primary`            | `bg-blue-500`     |
| `bg-secondary/muted`    | `bg-gray-100`     |
| `bg-card/background`    | `bg-white`        |
| `text-foreground`       | `text-gray-900`   |
| `text-muted-foreground` | `text-gray-500`   |
| `border-border/input`   | `border-gray-200` |

**Never hardcode colors** (no hex, no Tailwind palette colors, no OKLCH). Exception: Recharts requires hex colors for charts.

**Color meanings:**

- `primary` - Main actions, links (blue accent)
- `muted` - Disabled states, subtle backgrounds
- `destructive` - Delete, error actions

**Dark mode:** Automatic via CSS variables. Toggle with `document.documentElement.classList.toggle('dark')`.

**Spacing:** Page `p-6`/`p-8`, sections `gap-8`, components `gap-4`, inline `gap-2`.
