# Foundation revamp (review items 2–5)

## Goal
Make the app safe to run, smaller, tested where money is involved, and on current library versions. The interface redesign is a separate plan later.

## Assumptions (your answers hadn't arrived; change any of them)
- **Portfolio and Shopper:** remove the code, routes, nav links and routers, but **keep their database tables** for now. That can be undone. Dropping the tables waits until you confirm it.
- **Database changes:** rehearse on a copy database (`personal_suite_rehearsal`, same container) first. Right before the live decimal migration, take a single `pg_dump` file. It's **a one-off undo point for that migration only**: no backup script, schedule or routine gets added, because backups (item 1) are skipped for now. Every live command is shown to you first, along with the number of affected rows, and runs only after you approve it.
- **Redesign:** not in this plan. Splitting the 1,186-line invoices screen, fixing hardcoded colours and moving to `@trpc/tanstack-react-query` (it touches every component) go with the redesign.
- **Not upgrading:** Prisma 8 (it would mean rewriting every query), TypeScript 7 and ESLint 10 (lint tooling doesn't support them yet).

## Approach

**A. Security and local-only access**
- `package.json`: pin `next` / `eslint-config-next` to `16.5.3` and `react`/`react-dom` to `19.3.1`. Add `-H 127.0.0.1` to `dev` and `start`. `start.sh` calls `bun dev`, so it inherits the setting.
- `next.config.ts`: set `turbopack.root` to the project, which silences the lockfile warning.
- Restart the running app on port 3088 (PID 26772) so the new version and localhost binding take effect.

**B. Remove dead weight**
- Auth code: delete `src/lib/auth.ts`, `src/app/api/auth/`, `src/types/next-auth.d.ts`, the `signOut` button in `sidebar.tsx`, the `NEXTAUTH_*` entries in `src/env.ts`, the `next-auth/react` mock in `__tests__/setup.ts`, `__tests__/lib/auth.test.ts`, the NEXTAUTH cases in `__tests__/env.test.ts`, the auth cases in `tests/api.spec.ts`, and the `next-auth` and `@auth/prisma-adapter` packages. The `Account`/`Session`/`VerificationToken` **models stay in the schema** until step 11, so the migration baseline matches the live database.
- Portfolio and Shopper: delete `src/app/(dashboard)/portfolio`, `src/app/(dashboard)/shopper`, `src/components/portfolio`, `src/components/shopper`, `routers/portfolio.ts`, `routers/shopper.ts`, `lib/api/{yahoo-finance,openfigi,justetf,albert-heijn,jumbo}.ts`, `lib/utils/{unit-price,bonus-price,price-analytics}.ts` and their tests. Also remove the nav and home cards and the `yahoo-finance2` package. Their Prisma models stay until you confirm the drop.
- Remove the `hello` procedure and its tests, plus the unused `src/lib/workflows/`. Rename the package to `personal-suite` and rewrite the README to match.

**C. Database foundation** (rehearsed on the copy first)
- **How the copy gets used:** every rehearsal command sets the database for that command only. With `REHEARSAL_URL=postgresql://postgres:postgres@localhost:5433/personal_suite_rehearsal`, the command becomes `DATABASE_URL=$REHEARSAL_URL bunx prisma …`. `prisma.config.ts` loads `.env` through `dotenv/config`, and dotenv never overrides a variable that's already set, so the override wins.
- For app checks, a second dev server runs with `DATABASE_URL=$REHEARSAL_URL PORT=3099 bun run dev`. `src/lib/db.ts` reads `process.env.DATABASE_URL` directly, and Next doesn't override existing env vars either.
- Before each rehearsal command, a guard runs `psql "$REHEARSAL_URL" -Atc 'select current_database()'` inside the container, and the step stops unless it prints `personal_suite_rehearsal`. `.env` itself is never edited.
1. Check for drift (read-only): `prisma migrate diff --from-url $DATABASE_URL --to-schema prisma/schema.prisma` should come back empty before any schema edit.
2. Baseline: generate `prisma/migrations/0_init/migration.sql` with `migrate diff --from-empty`, then run `prisma migrate resolve --applied 0_init`. This only writes Prisma's bookkeeping table.
3. Migration `1_money_decimal` **lands together with its code change**. It changes the money columns to `Decimal(12,2)`: `RevenueEntry.rate/revenue/taxReservation/netIncome`, `CostEntry.vat/amountExclVat` and `RevenueTarget.targetValue`. Postgres converts in place with `ALTER COLUMN … TYPE numeric(12,2) USING round(x::numeric, 2)`, and no rows are removed. Generate it with `migrate diff`, review the SQL and apply it with `migrate deploy`; never use `db push` or `migrate dev`.
   - In the same step, a small new `src/lib/finance/money.ts` (`toNumber`, `sumDecimal`) lets the routers sum with `Prisma.Decimal` and convert to `Number()` at their output, so the UI keeps getting plain numbers.
   - It's applied in `revenue.ts` (entries list, kpis, byPeriod, byClient, byType, byInvoice, uninvoiced, btwByQuarter, targets, analytics), `costs.ts` (list, kpis, byPeriod, bySection, btwByQuarter), `simplicate.ts` (where `rate`/`revenue` are read) and `invoice-upload.ts`.
   - Type-check, the tests and a Finance page load against the copy (port 3099) must all pass before live is touched.
4. Migration `2_drop_auth_tables`: remove the three NextAuth models and their `User` relations from the schema and drop the tables. This happens after showing you their row counts and getting your go-ahead.
5. Change the `db:push`/`db:migrate` scripts to `migrate deploy`, plus a `db:migration:new` script that generates SQL without applying it.

**D. Fix the data bugs**
- New `src/lib/finance/sync.ts`: `planSync(localIds, notionEntries)` returns what to delete and what to upsert. It **refuses to run** when Notion returns 0 entries but local rows exist, or when the deletes would exceed 20% of local rows, unless `force` is passed. Both `revenue.sync` and `costs.sync` call it and run the deletes, upserts and timestamp update in one `ctx.db.$transaction` (60s timeout).
- `simplicate.push`: save `simplicateHoursId` right after `postHours` succeeds, before posting mileage. A mileage failure sets status `mileage_failed`, and a retry then posts only the mileage.
- New `src/lib/finance/where.ts` (`buildRevenueWhere`, `buildCostWhere`) replaces the 10 copied filter blocks.
- New `src/lib/finance/vat.ts`: move the VAT rate, quarter derivation and the 1a/4a/5b calculations out of `btw-dashboard.tsx`, `invoices-dashboard.tsx`, `costs.ts` and `revenue.ts`.

**E. Tests for the money code** (`__tests__/lib/finance/*.test.ts`)
- `money.test.ts`: Decimal sums and number conversion, including null values.
- `sync.test.ts`: empty-Notion guard, mass-delete guard, normal diff.
- `vat.test.ts`: quarter edges (31 Mar / 1 Apr), 4a without stored VAT, amount owed per quarter.
- `simplicate-push.test.ts` (db and client mocked): hours plus mileage, mileage failure then retry doesn't post hours twice, kilometres-only entries.
- `where.test.ts`: filter combinations.

**F. Library upgrades** (one commit-sized step each; checks after each)
1. In-range updates: `bun update` for tRPC, React Query, Radix, Tailwind, recharts, date-fns, pg, Prisma 7.10.1, vitest 4.1 (fixes the critical advisory), Playwright, and others.
2. Notion `@notionhq/client` 5: switch to the `2025-09-03` API. Look up the data source ID from the database ID (`databases.retrieve` → `data_sources[0].id`), then use `dataSources.query`, `dataSources.retrieve` and `pages.create({ parent: { data_source_id } })`. This changes `notion.ts` and `notion-costs.ts`. It's verified only against the copy, through the `REHEARSAL_URL` override and the port 3099 server; the live app on 3088 isn't synced during this step.
3. Zod 4: replace `errorMap` in `invoice-upload.ts` with `error`, update `z.string().url()` usages, and keep the vitest `inline: ['zod']` setting.
4. AI SDK 7 and `@ai-sdk/anthropic` 4: update `claude.ts`, and switch the model from `claude-sonnet-4-6` to `claude-sonnet-5-6`. I checked Anthropic's model deprecations page (platform.claude.com/docs/en/about-claude/model-deprecations, fetched 26 Dec 2026). `claude-sonnet-5-6` is listed as Active, retiring no sooner than 21 Dec 2027. `claude-sonnet-4-6` is Active, but can retire as soon as 17 Feb 2027.
5. Smaller majors: `lucide-react` 1.x (fix renamed icons), `@types/node` 24 to match Node 24, `jsdom`, `@vitejs/plugin-react` 6, `dotenv` 18, `@testing-library/jest-dom` 8.

## Risks
- The decimal conversion rounds stored values to cents. Rows with more than 2 decimals get counted on the copy and shown to you first.
- Notion v5 changes the shape of the API's responses. A full sync on the copy database must produce the same row count as today (506 revenue, 65 costs).
- The Simplicate push can't be tested live without creating real hours, so it's covered by mocked tests only.
- Between steps 9 and 10, the copy is on decimals while live still has floats. The code works with both, because `toNumber` accepts a number or a Decimal.

## Verification
`npm run type-check && npm run lint && npm run test:run && npm run format:check && npm run build`, then `bun audit` (target: no critical or high issues in production packages). On the copy database: sync counts match, and `SELECT sum(revenue)` matches before and after the migration. In the browser: Finance (revenue, costs, invoices, VAT tab) and Drawings load with no console errors. Finally, confirm port 3088 refuses connections from the LAN address.

## Steps
1. Upgrade Next.js to 16.5.3 and React to 19.3.1, add `-H 127.0.0.1` to the dev and start scripts, set `turbopack.root`, and run type-check, lint, test and build.
2. Restart the app on port 3088 and confirm it answers on localhost but refuses the LAN address.
3. Remove the NextAuth code, env entries, tests, packages and sign-out button, keeping the auth models in the schema; run the checks.
4. Remove the Portfolio and Shopper code, routes, nav entries, API clients, tests and `yahoo-finance2`, keeping their Prisma models; run the checks.
5. Remove the `hello` procedure, its tests and `src/lib/workflows/`, rename the package and rewrite the README.
6. Create the `personal_suite_rehearsal` copy database from the live one, confirm the row counts match, and confirm the `current_database()` guard prints `personal_suite_rehearsal`.
7. Run the read-only drift check against live and confirm it's empty.
8. Generate `0_init`, mark it applied on the copy (`DATABASE_URL=$REHEARSAL_URL`, after the guard), then on live.
9. On the copy only (`DATABASE_URL=$REHEARSAL_URL`, after the guard):
   - Generate and review `1_money_decimal`, apply it and run `bun db:generate`.
   - Add `money.ts`, the Decimal sums and the `Number()` output conversion in the revenue, costs, simplicate and invoice-upload routers, plus `money.test.ts`.
   - Count rows with more than 2 decimals, and confirm the money sums match before and after.
   - Type-check and the tests must pass, and the Finance page must load against the copy on port 3099 with no console errors.
10. Take the one-off pre-migration undo dump (`docker exec personal-suite-db pg_dump -U postgres -Fc personal_suite > backups/pre-1_money_decimal.dump`, gitignored; not a backup routine). Show you the live `prisma migrate deploy` command, run it after you approve it, then restart the app on 3088 so it uses the regenerated client.
11. Show you the auth table row counts. Remove the auth models, generate `2_drop_auth_tables` and apply it to the copy (`DATABASE_URL=$REHEARSAL_URL`, after the guard), then to live, only after you approve it.
12. Update the `db:*` scripts to the migrate-deploy workflow.
13. Add `src/lib/finance/sync.ts` with its guards and the transaction-wrapped sync in both routers, plus `sync.test.ts`.
14. Fix `simplicate.push` so a retry never re-posts hours, plus `simplicate-push.test.ts`.
15. Add `where.ts` and `vat.ts`, replace the duplicated code, and add their tests.
16. Run `bun update` for in-range versions and run the checks.
17. Upgrade to Notion client 5 with data sources.
    - Start the rehearsal server with `DATABASE_URL=$REHEARSAL_URL PORT=3099 bun run dev`, after the guard.
    - Trigger the revenue and costs syncs only on port 3099.
    - Verify the copy then holds 506 revenue and 65 costs entries, or more if Notion has newer entries.
18. Upgrade Zod to 4 and run the checks.
19. Upgrade the AI SDK to 7 and `@ai-sdk/anthropic` to 4, switch to `claude-sonnet-5-6`, and run the checks.
20. Upgrade lucide-react, @types/node, jsdom, plugin-react, dotenv and jest-dom, and run the checks.
21. Run the full verification: checks, build, `bun audit`, and a browser pass over Finance and Drawings.
22. Stop the port 3099 rehearsal server and drop the `personal_suite_rehearsal` copy database.
