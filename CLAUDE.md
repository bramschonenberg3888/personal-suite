<!-- gg:init:start -->

# personal-suite

Single-user personal dashboard: freelance revenue/costs synced from Notion (pushed on to Simplicate as hours) and an Excalidraw canvas. Binds to `127.0.0.1` only (`-H 127.0.0.1` in the `dev`/`start` scripts).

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
- **Status colours** are semantic tokens (`text-success`, `bg-warning/10`, `border-destructive/30`, `text-info`); never use palette classes like `text-green-600`. Chart fills may stay hex for categorical palettes, but the main series uses `var(--primary)` so charts follow the theme accent. `TabsList variant="line"` is the underlined sub-navigation style; the default is a pill group. Chart tooltip styles use `var(--card)`, not `hsl(var(--card))` (the theme variables are oklch).

- **No auth.** `createTRPCContext` hardcodes `DEFAULT_USER_ID = 'default-user'` and auto-creates that user; `protectedProcedure` is a pass-through. Never assume a session exists.
- **Schema changes go through migrations, never `db push` / `migrate dev`.** Edit `schema.prisma` → `bun db:migration:new <name>` (writes SQL, doesn't apply) → review → `bun db:migrate` (`migrate deploy`) → `bun db:generate`.
- **Money columns are `Decimal(12,2)`.** Sum with `sumDecimal`/`toDecimal`, write with `toCents` (rounds half-up from a float's decimal form), and convert with `toNumber`/`moneyToNumbers` at router output — the UI only sees numbers (`src/lib/finance/money.ts`).
- **Notion sync refuses mass deletes** (`src/lib/finance/sync.ts`): 0 entries from Notion with local rows, or >20% deletes, throws `CONFLICT` unless `force`; the UI asks before retrying with force.
- **Notion uses API `2025-09-03`**: rows/schema live on the database's first data source (`getDataSourceId` in `src/lib/api/notion.ts`, cached).
- **Prisma client is generated to `src/generated/prisma`** (custom `output`). Import `@/generated/prisma/client`, never `@prisma/client`. Run `bun db:generate` after any schema edit or types silently go stale.
- **`schema.prisma` has no `datasource.url`** — `prisma.config.ts` injects it from `.env` via `dotenv/config`. Prisma CLI commands fail unless `DATABASE_URL` is in `.env`.
- **Postgres runs on host port 5433** (compose maps `5433:5432`, container `personal-suite-db`), so `DATABASE_URL` is not the default 5432.
- **Runtime uses the `PrismaPg` adapter over a `pg` Pool** (`src/lib/db.ts`), reading `process.env.DATABASE_URL` directly, bypassing `src/env.ts`.
- **`SKIP_ENV_VALIDATION` is checked with `!!`** — `'0'` or `'false'` still skip validation. And `emptyStringAsUndefined: true` means `DATABASE_URL=` counts as missing and fails the build.
- **Playwright builds and starts production itself** (`npm run build && npm run start` on port **3088**, 120s timeout). E2E is slow and will not attach to a running `bun dev` on 3000.
- **Vitest inlines `zod`** (`server.deps.inline`) for ESM interop; changing zod version/config breaks unit tests before any app code does.
- **The 1-second `setTimeout` between Simplicate pushes is deliberate rate-limiting** (`src/lib/api/simplicate.ts`, `routers/simplicate.ts`) — removing it causes 429s mid-sync.
- **Server action body limit is 10mb** (`next.config.ts`) — invoice uploads are base64, so larger files fail at the boundary.
- **Credentials live in the DB, not env**: `NotionConnection` (database IDs) and `SimplicateConnection` (apiKey/apiSecret/employeeId). Only `NOTION_API_KEY` and `ANTHROPIC_API_KEY` are env vars, both optional.
- **`bunx eslint . --fix` runs on pre-commit** (husky), so files can change during commit.
- Folder path traversal in `drawing` stops at 50 levels to guard corrupted `parentId` chains; deleting a folder cascades subfolders but sets drawings' `folderId` to null.

## Placement

Routers → `src/trpc/routers/` (one per feature, registered in `_app.ts`); external clients → `src/lib/api/` (one per service); components → `src/components/[feature]/`. Features are independently editable; coordinate edits to `_app.ts`, `prisma/schema.prisma`, `src/components/layout/`.

<!-- gg:init:end -->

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
