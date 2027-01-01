<!-- gg:init:start -->

# personal-suite

Single-user personal dashboard: freelance hours, invoices, revenue and costs kept in the app (hours pushed on to Simplicate), and an Excalidraw canvas. Behind a Google sign-in for one account. Locally it binds to `127.0.0.1` only (`-H 127.0.0.1` in the `dev`/`start` scripts); the production target is Vercel + Neon (see **Hosting** below).

## What each tRPC router owns

- `revenue` — `RevenueEntry` KPIs, targets, projections, uninvoiced totals per year and the BTW revenue/VAT per quarter (from invoices)
- `invoices` — invoices made from hour entries: draft, send (assigns the number), mark paid, void; UI under Finance → Revenue → Invoices, `/finance/invoices/new` and `/finance/invoices/[id]`
- `hours` — clients, services and hour entries entered in the app (`/hours`, phone-friendly); the Clients and services editor lives in Finance → Settings
- `costs` — `CostEntry` records and their `Supplier`s, entered in the app (Finance → Costs; suppliers in Finance → Settings), with the BTW figures per quarter
- `invoiceUpload` — PDF/image → Claude structured extraction; it only reads, saving goes through `costs.entries.create` after review
- `simplicate` — pulls projects/services/employees, pushes revenue entries as hours + mileage (target resolved per service, `src/lib/finance/simplicate-target.ts`)
- `drawing` — Excalidraw scenes, folders, embedded files, libraries
- `notes` — BlockNote notes (tree with sub-pages, content save, backlinks, image upload; `create` also takes a plain-text `body`); UI under `/notes` and `/notes/[id]`, editor in `src/components/notes/editor/`
- `tasks` — tasks with status, priority, due date and repeat rule (`/tasks`: Today, Upcoming, Inbox, All)
- `projects` / `labels` — the Client → Project tree and the labels (managed in Settings → Labels/Projects, and in the Notes settings dialog, which reuses the same components); hub pages `/projects/[id]`, `/clients/[id]/workspace`, `/labels/[id]`
- `labelGroups` — the user's label groups (add, rename, reorder, delete); `settings` — the preferences JSON; `search` — ranked search across notes, tasks, projects, clients and labels (`all`) plus the palette's recent items
- `workspace` — the `@` mention search, current names of mentioned items (`resolveRefs`) and the client list for pickers

Pages are client components calling tRPC; there are no server-component DB reads.

**tRPC client usage** (`@trpc/tanstack-react-query`): get `const trpc = useTRPC()` from `@/trpc/client` inside a component, then `useQuery(trpc.x.y.queryOptions(input, opts))` / `useMutation(trpc.x.y.mutationOptions({...}))`. Invalidate with `queryClient.invalidateQueries(trpc.x.pathFilter())` (router/procedure) or `.queryFilter(input)`. There is no module-level `trpc` object.

## Gotchas / invariants

- **Backups:** a daily Windows task (`personal-suite-db-backup`) runs `scripts/backup-db.mjs`: dump → restore into a throwaway DB → compare row counts → prune (14 newest + one per month for 6 months). Dumps live in `backups/auto/` (gitignored), log in `backups/backup.log`. `bun db:backup` / `db:backup:verify` / `db:backup:schedule`. The script only ever drops `personal_suite_restore_check`.
- **Hosted backups:** a second task `personal-suite-db-backup-hosted` (13:30) runs the same script with `--hosted` (`bun db:backup:hosted` / `db:backup:hosted:verify`, `schedule-backup.ps1 -Hosted`). It dumps Neon via `HOSTED_DATABASE_URL` (the **direct** URL, `.env` only) in a throwaway `postgres:16-alpine` container into `backups/hosted/`, and restore-checks in the local container. Neon adds a `pg_attver` column option plain Postgres rejects, so the check strips those lines (`scripts/backup-helpers.mjs`). Neon's own history on this project is only 6 hours, so these dumps are the real backup. Docker Desktop must be running.
- **Status colours** are semantic tokens (`text-success`, `bg-warning/10`, `border-destructive/30`, `text-info`); never use palette classes like `text-green-600`. Chart fills may stay hex for categorical palettes, but the main series uses `var(--primary)` so charts follow the theme accent. `TabsList variant="line"` is the underlined sub-navigation style; the default is a pill group. Chart tooltip styles use `var(--card)`, not `hsl(var(--card))` (the theme variables are oklch).

- **Auth is Google-only, one allowed account** (Better Auth, stateless: the session lives in a signed, encrypted cookie, no auth tables). The real guard is server-side: `getAllowedSession` (`src/lib/auth.ts`) requires `user.email === AUTH_ALLOWED_EMAIL` and a verified email; it is used by `protectedProcedure` (UNAUTHORIZED otherwise) and the `(dashboard)` layout (redirect to `/login`). `src/proxy.ts` is only an optimistic cookie check. All data still belongs to `DEFAULT_USER_ID = 'default-user'`. There is no runtime auth bypass; e2e tests sign in with real signed cookies (`tests/auth.setup.ts`). Auth env vars are required when `NODE_ENV=production`, so a build without them fails.
- **Schema changes go through migrations, never `db push` / `migrate dev`.** Edit `schema.prisma` → `bun db:migration:new <name>` (writes SQL, doesn't apply) → review → `bun db:migrate` (`migrate deploy`) → `bun db:generate`.
- **Money columns are `Decimal(12,2)`.** Sum with `sumDecimal`/`toDecimal`, write with `toCents` (rounds half-up from a float's decimal form), and convert with `toNumber`/`moneyToNumbers` at router output — the UI only sees numbers (`src/lib/finance/money.ts`).
- **Hours are entered in the app (`hours` router), per client and service.** `Client` → `Service`; a service holds the rate (null = client default) and the Simplicate project, service and hour type (null hour type = the connection default). The rate is copied onto each entry. `RevenueEntry` keeps the legacy text `client`/`type`/`clientType` columns (the dashboards read them) and gains `clientId`/`serviceId`; renaming a client rewrites them. `type` is `Uren` or `Kilometers` (km-only).
- **Derived fields are computed in the app** (`deriveEntryFields`, `src/lib/finance/hours.ts`) and match the old Notion formulas on all 506 rows: revenue = exact minutes/60 x rate (km-only: km x per-km rate; non-billable = 0, no rate), tax reservation = round(revenue x 0.37), net income = round(revenue x 0.63) (not revenue minus tax), Dutch month names, ISO week, calendar year. Start times are wall-clock values stored as UTC. Client components must import `iso-week.ts`/`duration.ts`, never `hours.ts` (it pulls in Prisma and breaks the client bundle).
- **An invoice is its own record (`Invoice`); entries only point at it** (`RevenueEntry.invoiceId`, `ON DELETE SET NULL`). Statuses `draft` → `sent` → `paid`, plus `void` (from sent or paid; releases the entries). The number (`YYYY-NNN`, sequence per year of the invoice date) is assigned when the invoice is **sent**, never at draft, because Dutch invoice numbers must be consecutive without gaps; a void invoice keeps its number, so it is never reused. `issue` picks the next number inside a transaction and retries on the `(userId, number)` unique index (up to 3 times). Totals (excl. VAT, VAT, incl. VAT, income-tax reserve = sum of the entries' `taxReservation`) follow the entries while draft and are frozen when sent. The VAT rate is per invoice (default 21%, 0% possible); the BTW tab sums each sent/paid invoice's own VAT per quarter of its invoice date.
- **Entries on an invoice are locked**: `hours.entries.update/delete` reject any entry with an `invoiceId` (draft too, so a draft cannot silently shrink or change); remove it from the draft or void the invoice first. The `/hours` list shows the invoice number and disables edit/delete. A draft only accepts billable entries with revenue > 0 of its own client that are on no other invoice, otherwise the whole call is rejected.
- **Invoice dates are calendar days in Dutch time.** Imported dates are local midnight stored as UTC (22:00/23:00 the evening before); new ones are UTC midnight. Server code reads them with `amsterdamDay/Year/Quarter` (`src/lib/finance/invoice-shared.ts`), never `getFullYear()`. Browser code must import `invoice-shared.ts` (no Prisma), never `invoice.ts` (`invoiceTotals`, Decimal maths).
- **The old `invoiceNumber`/`invoiceDate`/`invoiceStatus` columns on `RevenueEntry` are dead**: filled by the Notion import until migration `4_invoices` turned them into 39 `Invoice` rows; nothing reads or writes them any more. Drop them in a later migration. The revenue import from Notion no longer exists (`revenue.sync`, `planNotionImport` and the revenue Notion settings are gone); `NotionConnection` is unused.
- **Simplicate stays hours-only**: invoices are never sent there.
- **Simplicate push resolves the target from the entry's service**; entries without a service (none after the migration) fall back to `SimplicateMapping` by client name. Services without a project are blocked up front and listed on the Simplicate Sync tab (`hours.services.unmapped`).
- **Costs live in the app; nothing reads or writes Notion any more.** The last import ran on 30 December 2026. `CostEntry.notionPageId` is a leftover (null for costs made in the app). `CostEntry.name` is a copy of the supplier name; `suppliers.update`/`merge` keep it in step. A supplier is matched on name or alias, ignoring case and (invisible) whitespace (`matchSupplier`, `src/lib/finance/costs-shared.ts`, safe for browser code), otherwise created. Suppliers are never deleted, only merged.
- **`CostEntry.vatSection` is `5b` (Dutch VAT), `4a` (outside the EU), `none` (no VAT, so VAT must be 0) or null (not decided yet).** 4b (reverse charge inside the EU) is left out on purpose: the BTW sums don't handle it yet, so offering it would give wrong figures. `missingCostFields` (UI) and the `needsAttention` filter in `where.ts` must list the same fields. Cost dates are UTC midnight; year and quarter come from `amsterdamYear/Quarter`.
- **Prisma client is generated to `src/generated/prisma`** (custom `output`). Import `@/generated/prisma/client`, never `@prisma/client`. Run `bun db:generate` after any schema edit or types silently go stale.
- **`schema.prisma` has no `datasource.url`** — `prisma.config.ts` injects it from `.env` via `dotenv/config`. Prisma CLI commands fail unless `DATABASE_URL` is in `.env`.
- **Local Postgres runs on host port 5433** (compose maps `5433:5432`, container `personal-suite-db`), so the local `DATABASE_URL` is not the default 5432. Local `.env` keeps pointing at it until cutover to Neon.
- **Runtime uses the `PrismaPg` adapter over a `pg` Pool** (`src/lib/db.ts`), reading `process.env.DATABASE_URL` directly, bypassing `src/env.ts`. The pool is capped at 5 and, only when `process.env.VERCEL` is set, registered with `attachDatabasePool` (`@vercel/functions`).
- **Migrations use `DIRECT_DATABASE_URL ?? DATABASE_URL`** (`prisma.config.ts`). On Neon `DATABASE_URL` is the **pooled** URL and `DIRECT_DATABASE_URL` the direct one; migrations are run by hand from the PC, never in the Vercel build. Use `sslmode=verify-full` in both.
- **`SKIP_ENV_VALIDATION` is checked with `!!`** — `'0'` or `'false'` still skip validation. And `emptyStringAsUndefined: true` means `DATABASE_URL=` counts as missing and fails the build.
- **Playwright builds and starts production itself** (`npm run build && npm run start` on port **3088**, 180s timeout). `start.sh` uses 3088 too: with the app running, use `E2E_PORT=3099 npx playwright test`. E2E is slow and will not attach to a running `bun dev` on 3000.
- **Vitest inlines `zod`** (`server.deps.inline`) for ESM interop; changing zod version/config breaks unit tests before any app code does.
- **The 1-second `setTimeout` between Simplicate pushes is deliberate rate-limiting** (`src/lib/api/simplicate.ts`, `routers/simplicate.ts`) — removing it causes 429s mid-sync.
- **Invoice uploads are capped at 3 MB per file** (`MAX_FILE_SIZE_MB` in `routers/invoice-upload.ts`, shared with the UI): they are base64 in a tRPC call and Vercel rejects request bodies over 4.5 MB. `serverActions.bodySizeLimit` in `next.config.ts` stays 10mb but is not the binding limit. A single Drawing save over 4.5 MB would also fail on Vercel (documented risk, no fix). The tRPC route sets `maxDuration = 60` (Hobby limit).
- **Credentials live in the DB, not env**: `SimplicateConnection` (apiKey/apiSecret/employeeId). Besides the auth and database variables, only `ANTHROPIC_API_KEY` (optional) is an env var in use. `NOTION_API_KEY`, `@notionhq/client` and the `NotionConnection` table are unused leftovers, to be dropped in part 5 of the costs work.
- **`bunx eslint . --fix` runs on pre-commit** (husky), so files can change during commit.
- **Notes and tasks (migration `6_notes_tasks`, local DB only so far; Neon is migrated by hand later):**
  - **A task block in a note is a real `Task`**, shown live by id (`tasks.byIds`); the note content only stores `{ type: 'task', props: { taskId } }`. `notes.saveContent` claims every task id in the content (`Task.noteId` = this note) and releases the ones that left it, but only where `noteId` is still this note, so the **last note saved with a block owns the task**. Tasks are never deleted by a save; unknown or foreign ids are ignored. A deleted task leaves a muted "Task deleted" block with Remove.
  - **`NoteLink` is rebuilt from the content on every save** (mentions and sub-page blocks, via `extractRefs`). Deleting a task or label, or archiving a note, removes links that point at it in the same transaction; backlinks only count live (unarchived) source notes. Mention chips whose target is gone render muted as deleted.
  - **A project's client drives `clientId`** (`resolveClientProject` in `routers/workspace-shared.ts`): a note or task in a project with a client always carries that client (a different one is BAD_REQUEST), and `projects.update` moves all of a project's notes and tasks when its client changes. Roll-ups by client use `clientId` alone. Projects are archived, never deleted.
  - **Recurrence runs from the due date** (`nextDueDate`, `src/lib/tasks/recurrence.ts`): the next occurrence after the due date, skipped forward to today (Amsterdam day) or later. Done spawns the successor at most once (`recurrenceSourceId` is unique; a P2002 race retries without spawning), so done → todo → done never makes a second task. Monthly/yearly rules pin `monthDay` so Jan 31 → Feb 28 → Mar 31.
  - **No multi-relation `include` on a write or inside `$transaction`**: Prisma then reads each relation with its own query in parallel on one connection, which triggers pg's "client.query() when already executing" warning (an error in pg 9). Write with `select: { id: true }` and read the row back outside the transaction (`loadTask` in `routers/tasks.ts`).
  - Due dates are calendar days stored as UTC midnight; the API returns them as `YYYY-MM-DD` strings.
  - **Client-safe helpers**: browser code imports `src/lib/notes/extract-refs.ts`, `src/lib/tasks/recurrence.ts` and `src/lib/tasks/task-shared.ts` (no Prisma), never a router. Image limits are mirrored in `components/notes/note-image.ts`.
  - The editor is BlockNote (MPL-2.0; never add the GPL `@blocknote/xl-*` packages), loaded with `dynamic(..., { ssr: false })` and themed with `@blocknote/shadcn` (its Tailwind classes come from the `@source` line in `globals.css`). `[] ` creates a task: the built-in checklist keeps working from the `/` menu but its own input rule is removed. Autosave is debounced at 1 s; two tabs on one note means last write wins.
  - Note images are `NoteImage` rows (max 3 MB, PNG/JPG/WebP/GIF, no SVG) served by `GET /api/notes/images/[id]` with the same session check as tRPC.
- **Settings, label groups, search and quick capture (migration `7_settings_labels`, local DB only so far):**
  - **Label groups are rows (`LabelGroup`), and `Label.kind` holds the group's `key`** (a slug made from the first name, never changed by a rename), so the three seed groups Theme/Subject/Category (`DEFAULT_LABEL_GROUPS`) are created lazily by the first `labelGroups.list` (`ensureLabelGroups`). `labels.create/update` validate `kind` against the user's groups. A group that still has labels cannot be deleted and the last group is kept (so the defaults never come back). UI reads names through `useLabelGroups()` (`groupName(key)` falls back to the key), never a constant.
  - **Preferences are one JSON row per user (`UserSettings.data`)**. The schema, the defaults and `resolveNav` live in `src/lib/settings/settings-shared.ts` (no Prisma); adding a preference needs no migration, only a field there. Stored values are read field by field (`parseSettings`), so a bad or old value falls back to its own default. `settings.update` takes a partial patch (patch validators deliberately carry no defaults, or a patch would reset untouched fields). The dashboard layout reads the row and passes it down (`SettingsProvider`), so navigation and accent render correctly on first paint; `useSettings()`/`useUpdateSettings()` (optimistic) are the client API. Home can never be hidden.
  - **Accent** is `data-accent` on `<html>` (CSS in `globals.css`, light and dark), cached in `localStorage` (`accent`) and applied before paint by the inline script in `app/layout.tsx`; `AccentApplier` keeps them in step with the saved value. Label colours (12) are `--label-*` tokens.
  - **Manifest:** `start_url` is `/start` (a client page that redirects to the chosen start page, `/hours` by default), plus `shortcuts` and a GET `share_target` that open `/capture`. These only work once the PWA is installed; a signed-out share goes to `/login` and loses the text.
  - **Search is plain `ILIKE`** (no extension, personal scale): the query is split into words, every word must appear in title or body, ranked in memory by `scoreItem` (title prefix > title contains > body, newest first on a tie; done tasks last), 8 per type. Snippets are `{ before, match, after }` parts rendered as `<mark>`, never as HTML. Limits: no typo tolerance or stemming, and at most 30 candidates per query are ranked. `notes.search` no longer exists; the notes sidebar uses `search.all({ types: ['note'] })`. If it gets slow or too crude, add a trigram or full-text index later.
  - **Shortcuts are in `src/lib/shortcuts.ts`:** Ctrl/Cmd+K opens the palette (skipped inside `.bn-editor`, where BlockNote uses it for links; the sidebar/phone button still works there), Alt+N opens quick capture everywhere. In the capture field Tab switches Task/Note (Shift+Tab still moves focus on).
  - **Quick-add parsing (`src/lib/tasks/quick-add.ts`, no Prisma)** reads Dutch and English dates (today, tomorrow, weekdays, next week, in N days/weeks, `yyyy-mm-dd`, `d-m`), `!high|!medium|!low` (also `!h` `!m` `!l`, `!hoog` `!laag`), `#label`, `+project` (matched to existing names only), and `every day|week|month|year|weekday`. The first date, priority and repeat win. **A backslash before a word keeps it literal** (`\monday`). A repeat without a date starts today. The capture dialog shows what was read as chips before saving. A task with no date, client or project is in the Inbox (`tasks.list({ view: 'inbox' })`).
  - The palette and the capture dialog are loaded with `dynamic` on first use; `CaptureHost`/`CommandHost` (in `AppShell`) own the shortcuts and the `useCapture()`/`useCommandPalette()` context.
- Folder path traversal in `drawing` stops at 50 levels to guard corrupted `parentId` chains; deleting a folder cascades subfolders but sets drawings' `folderId` to null.

## Placement

Routers → `src/trpc/routers/` (one per feature, registered in `_app.ts`); external clients → `src/lib/api/` (one per service); components → `src/components/[feature]/`. Features are independently editable; coordinate edits to `_app.ts`, `prisma/schema.prisma`, `src/components/layout/`.

<!-- gg:init:end -->

## Direction: the app becomes the source of truth

The main pivot (full detail and open questions in `.gg/plans/pivot-app-as-source-of-truth.md`): the app, not Notion, is the system of record for everything. Notion is to be cut out completely: hours are registered directly in the app (must work on a phone) and everything else happens there too. Decided: Neon as the database, Google sign-in, invoices kept in a predefined folder on the user's PC (path to be defined), imported by a manual push from desktop. Open tension: a hosted app can't read a local folder, so that step needs a local component.

**Hours, invoices, revenue and costs all live in the app now; the Notion code is gone.** Still to come for costs, each with its own plan: (2) a VAT quarter check, 4b and "Mark as filed" with a lock; (3) recurring costs and a new overview; (4) the invoice folder inbox; (5) dropping `NotionConnection`, `NOTION_API_KEY` and `@notionhq/client`. Also open: original currency with exchange rate (USD invoices get Claude's approximate euro amount). Migration `5_costs` is applied to the local database only.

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
