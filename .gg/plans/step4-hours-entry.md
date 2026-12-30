# Step 4: register hours in the app (replaces Notion hours entry)

## Goal
Register hours directly in the app, from a phone or desktop, with a better structure than Notion: a **client** has one or more **services**, and each service knows where it goes in Simplicate. Pushing to Simplicate then works per service instead of per client. Part of `pivot-app-as-source-of-truth.md`. Cutting Notion itself, and invoicing in the app, are separate plans.

## Findings
- **The gap you described:** Notion has `Klant` only, and `SimplicateMapping` maps one client name to one Simplicate project plus one optional service (`simplicate.push` in `src/trpc/routers/simplicate.ts`). With no service chosen it guesses one by date (`findServiceForDate`). The "thing under the project" is a **service** (Dutch: _dienst_) in Simplicate; each service has its own allowed **hour types** (_urensoort_).
- **How synkr does it** (`../synkr`): Client → Project, and each project mapping stores the Simplicate project, service and hour type (`ProjectMapping`, `destinationServiceId`, `destinationHourTypeId`). Push posts `employee_id, project_id, projectservice_id, type_id, hours, start_date, note, billable` and mileage separately. Same shape as our `postHours`/`postMileage`, so the client code stays. Synkr's rule: all syncs are manual; I keep that (manual push button).
- `RevenueEntry` is currently a Notion mirror: `notionPageId` is required and unique, `revenue`, `taxReservation`, `netIncome`, `year`, `quarter`, `month`, `monthNumber`, `week` are **Notion formula results** that the app only stores. A new entry has to compute them itself, with the same conventions, or dashboards, BTW and targets break.
- **Notion sync would damage app-created rows:** `revenue.sync` upserts every Notion row over the local one and deletes local rows missing in Notion. Rows created in the app have no Notion id. It must become create-only before the first app entry exists.
- Not phone-ready: `AppShell` has a fixed 256 px sidebar and `h-screen`; no manifest. `src/proxy.ts` would redirect a manifest request to `/login`.
- Invoice fields (`invoiceNumber`, `invoiceDate`, `invoiceStatus`) are also filled by Notion today. Nothing in the app edits them. Out of scope here, but **blocks cutting Notion**; it gets its own plan.
- Phone use needs the hosted app, so it depends on steps 14-16 of `step3`. Everything here is built and tested locally first.

## Assumptions (change any)
- Hours are entered as a **duration** (e.g. `1:30`, `1.5`, or +15/+30/+60 buttons); start and end time are optional extras that fill in the duration. No running timer in this step.
- One default service per client is created from today's data (named "Algemeen"); you add real ones (Development, Support, ...) in settings.
- Rate comes from the service, else the client's default, and is copied onto each entry so old entries never change when a rate changes.
- Kilometres stay an optional field on an entry; an entry with only kilometres is pushed as mileage.
- New table names: `Client`, `Service`. `RevenueEntry` keeps its name (renaming touches every query for no gain).

## Approach
**Data (one migration, `bun db:migration:new hours_entry`, reviewed, never `db push`):**
- `Client`: `id, userId, name, clientType?` (today's "Type klant", used by invoice filters), `defaultRate Decimal(12,2)?`, `active`, unique `(userId, name)`.
- `Service`: `id, userId, clientId, name, rate Decimal(12,2)?` (null = client default), `simplicateProjectId?, simplicateServiceId?, simplicateHourTypeId?` (null hour type = the connection default), `billableDefault`, `active`, unique `(clientId, name)`.
- `RevenueEntry`: `notionPageId` becomes optional (unique stays; Postgres allows many nulls); add `clientId?`, `serviceId?` (both `onDelete: SetNull`). The text `client`/`type` columns stay as the legacy name and as a denormalised copy of the client name so existing dashboards keep working.
- Data step inside the migration: one `Client` per distinct `RevenueEntry.client` (clientType = most common, default rate = latest rate), one "Algemeen" `Service` per client copying `SimplicateMapping` (project and service), then link existing entries by client name. Row counts before and after must match. Take a `bun db:backup` first and apply to Neon by hand only after you say so.

**Derived values (`src/lib/finance/hours.ts`, pure, unit tested):** `deriveEntryFields({ start, minutes, billable, rate })` returns `hours, year, quarter, month, monthNumber, week, revenue, taxReservation, netIncome`. The exact formulas (quarter label, Dutch month spelling, week numbering, rounding, tax reservation percentage, whether non-billable rows get revenue) are **read off the existing 506 rows first** (step 1), not guessed. Acceptance: the function reproduces the stored Notion values on all existing rows (a one-off script reports mismatches; a representative fixture goes in the test). If the tax reservation depends on client type, it becomes a small settings value instead of a constant.

**Router (`src/trpc/routers/hours.ts`, registered in `_app.ts`):** all `protectedProcedure`, all scoped by `ctx.userId`, money via `toCents`.
- `clients.list/create/update/archive`, `services.create/update/archive` (a service's Simplicate ids are validated as non-empty strings; the settings UI offers values from the existing `simplicate.projects/services/hourTypes` queries).
- `entries.create/update/delete`, `entries.recent` (last 14 days grouped for the page, plus the last-used service per client). `create`/`update` run `deriveEntryFields`; validation: date not more than 1 year ahead, minutes 1 to 1440, km 0 to 2000, description max 500, service must belong to the client.

**Simplicate push (`simplicate.push`):** resolve `projectId / serviceId / hourTypeId` from the entry's service (hour type falls back to `connection.hoursTypeId`, service falls back to `findServiceForDate` only when the service has none). Entries without a service use the old `SimplicateMapping` by client name until Notion is removed. Kilometre-only is detected by "no hours and km > 0" (plus the legacy `type === 'Kilometers'`). The idempotency ordering (save `simplicateHoursId` right after the post) and the 1 s delay stay unchanged. The sync tab flags entries whose service has no Simplicate mapping instead of failing late.

**Notion sync:** `revenue.sync` becomes create-only (skip rows whose `notionPageId` exists, never update, never delete) and ignores rows with a null `notionPageId`. This protects app edits and app-created entries; it is also the first half of removing Notion.

**UI:**
- Responsive shell: below `md` the sidebar is replaced by a bottom tab bar (Home, Hours, Finance, Drawings), `h-dvh`, safe-area padding, touch targets of at least 44 px. Desktop unchanged.
- New page `src/app/(dashboard)/hours/page.tsx` + `src/components/hours/*`: quick-add form (client, then service chips defaulting to the last used one, date defaulting to today, duration, description, billable, optional km and times), then this week's entries grouped per day with day and week totals, edit and delete (confirm), and a Simplicate status per row. Sidebar entry "Hours".
- Finance → Settings: "Clients and services" editor replaces the project mapping table in `SimplicateSettings`; the Simplicate connection fields stay.
- `src/app/manifest.ts` (standalone, start `/hours`, existing icon) so it can be added to the phone's home screen; `src/proxy.ts` matcher excludes `manifest.webmanifest`.
- Strings stay English like the rest of the app; shadcn components and semantic colour tokens only.

## Files
`prisma/schema.prisma`, new migration; `src/lib/finance/hours.ts` (+ `duration.ts` for parsing `1:30`/`1.5`); `src/trpc/routers/hours.ts`, `_app.ts`, `revenue.ts` (sync), `simplicate.ts` (push); `src/components/hours/*`, `src/components/simplicate/simplicate-settings.tsx`, `src/components/layout/{app-shell,sidebar,bottom-nav}.tsx`, `src/app/(dashboard)/hours/page.tsx`, `src/app/manifest.ts`, `src/proxy.ts`; tests below; `CLAUDE.md` and the pivot plan updated at the end.

## Risks
- Derived formulas differ from Notion in an edge case (week 53, rounding, non-billable) and silently skew dashboards. Mitigated by the all-rows comparison before any UI is built.
- The data step of the migration links entries by client name; names that differ only by spelling become separate clients. Report distinct names before applying; fix by hand in the app.
- Hobby-plan limits don't matter here (small writes), but the form must work on a slow phone connection: optimistic list update and a clear error on failure.
- Until the app is deployed (step3 steps 14-16) the phone can't reach it; the feature is testable locally on desktop and with a narrow viewport.

## Verification
- `npm run lint`, `npm run type-check`, `npm run format:check`, `npx vitest run`, `npx playwright test` (port 3088 free).
- New unit tests: `__tests__/lib/hours.test.ts` (derivations incl. quarter and year boundaries, week edges, billable/non-billable, rounding), `__tests__/lib/duration.test.ts`, `__tests__/trpc/hours.test.ts` (create computes fields, wrong-client service rejected, other user's rows invisible), `__tests__/trpc/simplicate-push.test.ts` extended (service mapping used, hour type fallback, km-only, legacy fallback), a sync test for create-only behaviour.
- Migration: row counts of `RevenueEntry` equal before and after, every entry with a client has a `clientId` and `serviceId`, `bun db:migrate:status` up to date.
- Browser: signed-in `/hours` at a 390 px viewport (add, edit, delete an entry, bottom nav visible, no console errors) via a new `tests/hours.spec.ts`; screenshot reviewed.
- A real push of one new test entry to Simplicate only with your go-ahead.

## Steps
1. Read-only data check against the local database: distinct `type`, `clientType` and `client` values, and how `year, quarter, month, week, revenue, taxReservation, netIncome` relate to `start, hours, rate, billable`; write the findings (formulas and any oddities) into this plan.
2. Add `src/lib/finance/hours.ts` and `duration.ts` with unit tests; add a one-off script that runs `deriveEntryFields` over all existing rows and reports mismatches; fix the function until it reports none (or each exception is explained).
3. Edit `schema.prisma`, create the migration with `bun db:migration:new hours_entry`, add the client/service data step, review the SQL, take `bun db:backup`, apply locally with `bun db:migrate` and `bun db:generate`, and check the row counts.
4. Make `revenue.sync` create-only and null-safe; add the test.
5. Add the `hours` router (clients, services, entries) with validation and tests; register it.
6. Change `simplicate.push` to resolve from the service, with the legacy fallback and the unmapped-service warning data; extend its tests.
7. Build the responsive shell (bottom nav, `h-dvh`), the sidebar entry, the manifest and the proxy matcher change.
8. Build the `/hours` page: quick-add form, weekly grouped list, edit and delete.
9. Replace the project mapping table in `SimplicateSettings` with the clients and services editor (Simplicate project, service and hour type pickers); show unmapped services on the Simplicate Sync tab.
10. Add `tests/hours.spec.ts` (390 px viewport) and run lint, type-check, format check, vitest and Playwright; fix everything they report.
11. Review the page at a phone width in the browser and fix layout problems.
12. Update `CLAUDE.md` (routers list, gotchas: services, create-only sync, derived fields) and the pivot plan (hours entry done, invoicing in the app is the next blocker), then report; commit and push only if you ask.

## Step 1 findings (read off the 506 local rows, 28 Dec 2026)
Every formula below reproduces all 506 stored rows (0 mismatches), checked in SQL.
- `type`: `Uren` 404, `Kilometers` 102. `clientType`: SCEX 449, BSC 30 (Groei Accountants), empty 27. Clients: Bangma Verpakking, Toppy, MMG, Welkoop, SCEX, Worldpack, Groei Accountants, AFL Groep, Hexspoor, plus 25 rows with no client (all unbillable km).
- `minutes` = end - start - `breakMinutes`; `hours` = minutes / 60 (all entries are multiples of 15 min). Km rows have no hours, minutes or end time; `kilometers` is set.
- `revenue` = round(`hours` or `kilometers` x `rate` (null = 0), 2). Non-billable rows have no rate, so revenue is 0. Kilometres use the same formula with a rate of 0.40 or 0.45.
- `taxReservation` = round(revenue x 0.37, 2), the same for BSC and SCEX, so a constant 37% is fine.
- `netIncome` = round(revenue x 0.63, 2), **not** revenue minus the rounded tax (they differ by 1 cent on 106 rows).
- `year` = calendar year of start. `quarter` = `Q1`..`Q4`. `month` = Dutch capitalised name (Januari, Februari, Maart, April, Mei, Juni, Juli, Augustus, September, Oktober, November, December). `monthNumber` 1-12. `week` = ISO week number (Postgres `extract(week)`), so week 1 can fall in a different year than `year`; no row sits on that edge yet.
- `startTime` holds wall-clock time with no timezone (stored as if UTC); km rows are at 00:00.
- Oddity: one non-billable Uren row (Groei Accountants, 2025-10-30) still has rate 115 and revenue 115. The app does not copy this; a non-billable entry gets rate null and revenue 0.
- Latest rates: hours 55 (SCEX), 90 (Bangma), 100 (Toppy, Worldpack), 110 (MMG, Welkoop), 115 (Groei); km 0.40 or 0.45 per client.
- Simplicate: 323 rows `synced`, 183 empty. `SimplicateMapping` has 3 project rows (MMG, Toppy, Welkoop), all with a service id; no hourtype rows.

## Step 2 result
`deriveEntryFields` reproduces 505 of 506 stored rows exactly (hours, year, quarter, month, monthNumber, week, revenue, taxReservation, netIncome). The one exception is the Groei Accountants entry of 2025-10-30 (non-billable but with rate 115): explained above, and the app deliberately gives non-billable entries zero revenue. Other choices: `hours` is stored to 4 decimals (all existing values are exact 15-minute multiples), revenue uses exact minutes, and an entry with both hours and km earns on hours only (km revenue needs a km-only entry with its own per-km rate). The comparison ran as a throwaway test against the local DB and was deleted.

## Result (28 Dec 2026)
All 12 steps done. Deviations from the plan, all small:
- `revenue.sync` is create-only as planned, but it still refreshes `invoiceNumber`, `invoiceDate` and `invoiceStatus` of known rows. Without that, invoice status set in Notion would stop reaching the app, and nothing in the app edits those fields. `force` was removed from its input.
- Push tests were extended in `__tests__/lib/finance/simplicate-push.test.ts` (where they already lived), and the sync test in `__tests__/lib/finance/sync.test.ts` plus a router test `__tests__/trpc/revenue-sync.test.ts`.
- The unmapped-service warning is a new query `hours.services.unmapped` (the existing `syncStatus` also got a `mappingError` field). A GET with 500 entry ids would have been too long a URL.
- An entry with both hours and km earns on hours only; a km-only entry needs its own per-km rate in the form.
- `isoWeek` lives in `src/lib/finance/iso-week.ts` so client components don't import Prisma.
- The migration is applied to the local database only (backup taken first). Neon still needs a hosted backup and `bun db:migrate`.
