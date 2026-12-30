# Step 5: invoices in the app (replaces Notion invoice fields)

## Goal
Make an invoice by selecting hour entries in the app. An invoice is its own record (client, number, dates, status, VAT, income-tax reserve estimate); entries only point at it. After this, the app no longer needs Notion for revenue. Part of `pivot-app-as-source-of-truth.md`. Costs (`CostEntry`, cost sync, cost invoice upload to Notion, `NotionConnection` itself) stay as they are and get their own plan.

## Decisions (from you)
- No PDF creation now. The invoice is a record; PDF may come later without changing the model.
- VAT per invoice (default 21%), plus an estimate of what to reserve for income tax (inkomstenbelasting).
- Numbering `YYYY-NNN`; the first invoice of 2027 is `2027-001`.
- Statuses draft, sent, paid; plus `void` to undo a sent invoice and release its entries.
- Simplicate stays hours-only: no invoice sync.

## Findings
- Today an "invoice" is just entries sharing `invoiceNumber` (text). Fields `invoiceNumber`, `invoiceDate`, `invoiceStatus` on `RevenueEntry` are only filled by Notion; the create-only import refreshes them on known rows. App-made entries (no `notionPageId`) can never get them.
- Readers of these fields: `revenue.entries.byInvoice`, `uninvoiced`, `invoiceFilterOptions`, `btwByQuarter` (`src/trpc/routers/revenue.ts`), `buildRevenueWhere` (statuses, `invoiceDate` range; `src/lib/finance/where.ts`), `src/components/invoices/*` (`invoice-calculations.ts` matches status text `betaald`/`gefactureerd`, groups by invoice date), `simplicate.ts` line ~398 (`entry.invoiceDate` as date fallback).
- BTW today: `btwByQuarter` sums entry `revenue` per quarter of `invoiceDate`; `btwQuarterSummary` applies the single constant `VAT_RATE` (0.21, `src/lib/finance/vat.ts`). Moving to per-invoice VAT amounts keeps the quarter rule (invoice date) and makes a 0% invoice possible.
- Income-tax reserve today: `TAX_RESERVATION_RATE = 0.37` of revenue, stored per entry as `taxReservation` (`src/lib/finance/hours.ts`). The invoice reserve is the sum of its entries' `taxReservation`, so invoice, entry and dashboard numbers agree. It is an estimate on revenue, not on profit.
- Gate to remove: the Invoices dashboard and the Revenue dashboard only render when `revenue.connection.get` has a `revenueDatabaseId` and carry a Notion sync button. With Notion cut for revenue these must no longer depend on it.
- Dutch rule that shapes the design: invoice numbers must be consecutive without gaps. So the number is assigned when the invoice is **sent**, not at draft; a voided invoice keeps its number (status `void`).
- I could not query the database in plan mode, so the real status values and number formats are checked in step 1.

## Approach
**Data (one migration, `bun db:migration:new invoices`, never `db push`, backup first, local only until you say so):**
- `Invoice`: `id, userId, clientId (required, Restrict), number String? , issueDate DateTime?, dueDate DateTime?, status ('draft'|'sent'|'paid'|'void', default 'draft'), paidAt?, vatRate Decimal(5,4) default 0.21, amountExclVat, vatAmount, amountInclVat, taxReservation (all Decimal(12,2), snapshot, filled when sent), notes?, createdAt, updatedAt`. Unique `(userId, number)` (nulls allowed for drafts). Indexes on `userId`, `(userId, status)`, `clientId`.
- `RevenueEntry`: add `invoiceId String?` (FK, `onDelete: SetNull`, index). The three legacy columns stay untouched and unused; drop them in a later migration once you have used the new flow for a while.
- Data step in the migration: one `Invoice` per distinct `(userId, invoiceNumber)`: client from the entries' `clientId`, `issueDate` from `invoiceDate`, status mapped from the Notion text (`Gefactureerd` → sent, `Betaald` → paid, anything else listed in step 1 and decided before applying), `vatRate` 0.21, totals = sums of entry `revenue` and `taxReservation` with VAT = 21% of revenue, `paidAt`/`dueDate` null (unknown), then set `invoiceId` on the entries. Acceptance: invoice count equals distinct numbers, per-invoice revenue and reserve equal the old grouping, and no entry that had a number is left without `invoiceId`.

**Pure logic (`src/lib/finance/invoice.ts`, unit tested):** `invoiceTotals(entries, vatRate)` (cents via `toCents`; VAT on the summed total, not per line), `nextInvoiceNumber(existingNumbers, issueDate)` (`YYYY-NNN`, sequence per year of the issue date, ignores numbers not in that format), `isOverdue(invoice, now)` (sent and `dueDate` in the past; derived, never stored), `DEFAULT_PAYMENT_DAYS = 30` (due date default, editable per invoice).

**Router (`src/trpc/routers/invoices.ts`, registered in `_app.ts`):** all `protectedProcedure`, scoped by `ctx.userId`.
- `invoices.list` (filters: year of issue date, status, client type; includes totals and overdue flag), `invoices.get` (with its entries), `invoices.uninvoiced` (`clientId`: billable entries with revenue and no invoice, for the picker; plus per-year totals for the dashboard).
- `invoices.createDraft({ clientId, entryIds, vatRate?, notes? })`: every entry must belong to the user and the client, be billable, have revenue and have no invoice (else reject the whole call). `invoices.update` (draft only): vat rate, dates, notes, add or remove entries. `invoices.deleteDraft`.
- `invoices.issue({ id, issueDate, dueDate })`: in one transaction check the entries are still free, assign the next number (retry on unique-violation up to 3 times), freeze the totals, status → sent.
- `invoices.markPaid({ id, paidAt })` (sent → paid). `invoices.void({ id })` (sent or paid → void, entries released; the number stays used). No other transitions.
- Entries on a non-draft invoice are locked: `hours.entries.update/delete` reject them with a clear message (draft-invoiced entries are also locked against delete, so a draft cannot silently shrink). `hours.entries.recent` returns the invoice number so the list can show it.
- `revenue.entries.byInvoice`, `uninvoiced`, `invoiceFilterOptions` and `btwByQuarter` now read from `Invoice` (`btwByQuarter`: sent and paid invoices, quarter of `issueDate`, summing `amountExclVat` and `vatAmount`). `buildRevenueWhere` loses its invoice-status and invoice-date options. `simplicate.ts` date fallback no longer uses `invoiceDate`. `btw-dashboard.tsx` uses the invoice VAT amounts instead of `VAT_RATE x revenue`.
- Remove revenue Notion sync: `revenue.sync`, `planNotionImport` and its tests, the revenue part of `notion.ts`, the sync buttons and the `connection`/`revenueDatabaseId` gates in `invoices-dashboard.tsx` and `revenue-dashboard.tsx`, `notion-settings-dialog` revenue field. Costs and the shared `NotionConnection` table stay.

**UI**
- Finance → Invoices tab: existing dashboard now fed by `Invoice` (status filter uses the four statuses, overdue badge, `Reserve` column), plus a **New invoice** button.
- `src/app/(dashboard)/finance/invoices/new/page.tsx`: pick a client, see its uninvoiced entries (date, description, hours, amount) with checkboxes, select-all, running totals (excl. VAT, VAT, incl. VAT, income-tax reserve), VAT rate field, save as draft.
- `src/app/(dashboard)/finance/invoices/[id]/page.tsx`: entries, totals, dates, notes; draft: edit, add or remove entries, delete, **Send** (shows the number it will get); sent: **Mark paid**, **Void** (confirm); paid: **Void** only.
- `/hours` list: an invoiced entry shows its number and has edit/delete disabled.
- Strings in English, shadcn components, semantic colour tokens, phone usable (the picker is a stacked list, not a wide table).

## Files
`prisma/schema.prisma`, new migration; `src/lib/finance/{invoice.ts,vat.ts,where.ts}`; `src/trpc/routers/{invoices.ts,revenue.ts,hours.ts,simplicate.ts,_app.ts}`; `src/components/invoices/*`, `src/components/finance/btw-dashboard.tsx`, `src/components/revenue/{revenue-dashboard.tsx,notion-settings-dialog.tsx}`, `src/components/hours/entry-list.tsx`; `src/app/(dashboard)/finance/invoices/**`; `src/lib/api/notion.ts`, `src/lib/finance/sync.ts` (revenue import removal); tests below; `CLAUDE.md` and the pivot plan.

## Risks
- Migrated VAT is assumed 21% on every old invoice; an old invoice that was really 0% (reverse charge) will show the wrong VAT. Step 1 lists clients with unusual patterns so you can correct them in the app.
- Notion statuses other than the two I know would map wrongly; the migration stops (raises) on an unknown value instead of guessing.
- Quarter totals for BTW can shift if a Notion invoice had entries with different invoice dates. Step 1 reports such invoices; the migration uses the earliest date and logs the rest.
- Removing the revenue import is one-way for the app (Notion revenue edits no longer arrive). Do a last look in Notion before applying to Neon.
- Hosted database: applying the migration to Neon needs a hosted backup and your go-ahead; local only until then.

## Verification
- `npm run lint`, `npm run type-check`, `npm run format:check`, `npx vitest run`, `npx playwright test` (port 3088 free).
- New unit tests: `__tests__/lib/invoice.test.ts` (totals and rounding, VAT 0 and 21, number sequence incl. 2027-001, other formats ignored, overdue), `__tests__/trpc/invoices.test.ts` (draft rules: other client's or already invoiced or non-billable entries rejected; issue assigns number and freezes totals; transitions; void releases entries; locked entries cannot be edited or deleted by `hours.entries`; other user's rows invisible), updated `revenue` router tests for the new readers and the BTW quarter sums.
- Migration: invoice count, per-invoice revenue and reserve equal the old grouping on all existing rows (a one-off script reports mismatches); `RevenueEntry` count unchanged (506 locally); `bun db:migrate:status` up to date.
- Browser: `tests/invoices.spec.ts` at 390 px: pick entries, save as draft, totals correct, delete draft, cleanup in `finally`. Issuing consumes a real invoice number, so the issue, pay and void paths are covered by router tests only, never by e2e against your database. Screenshot of the picker and detail page reviewed.

## Steps
1. Read-only data check on the local database: distinct `invoiceStatus` values, invoice number formats, invoices whose entries have several dates or clients, clients with unusual VAT, entries with a number but no revenue; write the findings and the status mapping into this plan.
2. Add `src/lib/finance/invoice.ts` with unit tests (totals, VAT, number sequence, overdue).
3. Edit `schema.prisma`, create the migration with `bun db:migration:new invoices` including the data step, review the SQL, take `bun db:backup`, apply locally with `bun db:migrate` and `bun db:generate`, then run the comparison script and check row counts.
4. Add the `invoices` router (draft, update, issue, markPaid, void, list, get, uninvoiced) with tests, and register it.
5. Lock invoiced entries in `hours.entries.update/delete` and return the invoice number from `entries.recent`; extend the hours tests.
6. Move `revenue.entries.byInvoice`, `uninvoiced`, `invoiceFilterOptions` and `btwByQuarter` plus `buildRevenueWhere` and the `simplicate.ts` fallback onto `Invoice`; update the BTW dashboard and the affected tests.
7. Remove the revenue Notion sync (router, `planNotionImport`, revenue Notion mapping, sync buttons, connection gates, revenue field in the Notion settings dialog) and its tests; keep costs untouched.
8. Rework the Invoices tab for the new data (statuses, overdue, reserve column, New invoice button).
9. Build the new-invoice page (client, entry picker, live totals, draft) and the invoice detail page (edit, send, mark paid, void, delete draft); show the invoice number and lock on the `/hours` list.
10. Add `tests/invoices.spec.ts` (390 px viewport, draft only, cleanup in `finally`) and run lint, type-check, format check, vitest and Playwright; fix everything they report.
11. Review the picker and detail pages at phone width and desktop in the browser and fix layout problems.
12. Update `CLAUDE.md` (invoice model, numbering rule, locked entries, revenue import removed) and the pivot plan (invoicing done, remaining Notion: costs), then report; commit and push only if you ask.

## Step 1 findings (local database, read-only, 28 Dec 2026)
- 506 entries, 1 user (`default-user`), 463 with an invoice number, 39 distinct numbers (2024: 4, 2025: 15, 2026: 20).
- `invoiceStatus`: `Betaald` 439 rows, `Gefactureerd` 24 rows (only invoice `2026-020`), `Niet gefactureerd` 43 rows (none has a number). Mapping: `Betaald` -> paid, `Gefactureerd` -> sent, `Niet gefactureerd` never has a number so creates no invoice. The migration raises on any other status.
- Number format: all `YYYY-NNN`, but `2026-011` and `2026-013` are stored with a leading newline (13 rows). Trimming creates no collision. The migration trims whitespace.
- Every invoice has one status, one date and no entry without revenue. All 463 numbered entries have a `clientId`. Dates sit at local midnight stored as UTC (22:00/23:00); they are copied as-is so quarters stay as today.
- Four invoices have entries for two clients: `2025-007`, `2025-008` (Worldpack + Toppy), `2025-010` (Toppy + Worldpack), `2026-018` (SCEX + MMG). Decision: the invoice gets the client with the largest revenue on it (Worldpack, Worldpack, Toppy, SCEX); the entries keep their own client. Correctable later; reported in the final summary.
- The `taxReservation / revenue` ratio is 0.37 on every row, so reserve sums are consistent.
- Gaps in the number sequence: `2026-011` and `2026-013` exist; no other gaps found (2026-001 to 2026-020 all present).
- Local DB has migrations 0 to 3 applied. Scratch queries lived outside the repo.

## Implementation notes (28 Dec 2026)
- Step 3 ran on a scratch copy first: success path and a forced failure (a bad status aborted the whole migration, leaving no `Invoice` table and no `invoiceId` column). Then applied to the local database after `bun db:backup` (restore check passed). Comparison script, 39 invoices: count, per-invoice revenue and reserve, VAT, status, date and every entry link match; 463 entries linked; `RevenueEntry` count still 506. Not applied to Neon.
- Deviations from the plan: (1) entries on a draft invoice are locked against update too, not only delete (an edit would make the draft's totals stale or break the one-client rule); (2) `revenue.entries.byInvoice` and `invoiceFilterOptions` were removed rather than rewritten, because `invoices.list` and `invoices.filterOptions` replace them; (3) added `invoices.nextNumber` so the Send dialog can show the number; (4) added `invoice-shared.ts` so the browser never imports Prisma; (5) invoice dates are read as Amsterdam calendar days; (6) the migration also adds CHECK constraints on `status` and on number-required-unless-draft; (7) the dashboard's "Not invoiced" total now counts only billable entries with revenue (it used to include one non-billable row).
- Not covered by e2e, by design: send, mark paid and void (they consume a real invoice number); covered by `__tests__/trpc/invoices.test.ts`.
