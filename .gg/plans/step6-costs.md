# Step 6: costs in the app (switch over from Notion)

## Goal
Costs become the app's own records. Import from Notion one last time, tidy suppliers and VAT labels, then add, edit and delete costs in the app. After this nothing reads from or writes to Notion. This is part 1 of the agreed costs design and of `pivot-app-as-source-of-truth.md`.

**Later parts, each with its own plan:** (2) VAT quarter check, 4b and "Mark as filed" with a lock; (3) recurring costs and the new overview; (4) invoice folder inbox; (5) drop `NotionConnection`, `NOTION_API_KEY` and `@notionhq/client`. Also not in this part: original currency and exchange rate, file names, investment label.

## Findings
- Local database: 65 costs, last synced 22 July 2026, newest cost 6 July. How much Notion has beyond that is **not known yet**: the read-only comparison could not run in plan mode, so it is step 1.
- `costs.sync` (`src/trpc/routers/costs.ts`) overwrites local rows and deletes rows that Notion lacks. It must be gone before the first cost is made in the app.
- `CostEntry.notionPageId` is required, so an app-made cost cannot be saved today. `invoiceUpload.confirm` writes to Notion first.
- `vatSection` has five variants for two meanings: `4a. Leveringen/...` (45), `4a` (3), `5b. Voorbelasting` (14), `5b Voorbelasting` (1), empty (2). BTW sums already use `startsWith('4a')`, so tidying the labels must not change any quarter.
- Duplicate supplier names: Anthropic (3 spellings), Skool (2), e-Boekhouden (2, one as "SkillSource (e-Boekhouden.nl)"), 123inkt (2, differing in invisible whitespace).
- One empty row ("Unnamed": no date, no amount) came from Notion.
- `invoice-upload.ts` derives year and quarter in the server's timezone; invoices already use `amsterdamYear/Quarter` (`src/lib/finance/invoice-shared.ts`).
- The dashboard remembers selected VAT labels in the browser (`finance.costs.selectedSections`). Old labels would silently filter everything out after the clean-up.
- Neon is behind: its dumps have 12 tables against 15 locally, so migrations 3 and 4 are not applied there.

## Approach
**Last import (local database only).** A throwaway read-only script outside the repo compares Notion with the local rows: new, changed, missing in Notion. Then a backup, then the existing `costs.sync` runs once. If the comparison shows any local row would be **deleted**, stop and ask first.

**Data (one migration, `bun db:migration:new costs`, never `db push`):**
- `Supplier`: `id, userId, name, aliases String[] default [], defaultVatSection?, defaultCategory?, active, createdAt, updatedAt`; unique `(userId, name)`.
- `CostEntry`: `notionPageId` becomes optional (stays unique); add `supplierId?` (FK, `ON DELETE RESTRICT`, index), `category?`, `createdAt`, `updatedAt`. `name` stays as a copy of the supplier name, as `RevenueEntry.client` does.
- Data step: trim names including invisible whitespace; map the known spellings to one supplier and keep the old ones as aliases; every other name becomes its own supplier; link the costs. Rewrite `vatSection` to `4a` or `5b`; empty stays empty. Fill supplier defaults and `category` from an explicit list that is written after the import, when all names are known.
- The migration aborts and rolls back on an unknown VAT label or a named cost without a supplier. It deletes no costs and changes no amount or date.

**Shared logic (`src/lib/finance/costs-shared.ts`, no Prisma import):** `VAT_SECTIONS` (`5b` Dutch VAT, `4a` outside the EU, `none` no VAT) with labels; `COST_CATEGORIES` (software and AI, hardware, office, learning, bank and administration, other); `matchSupplier(name, suppliers)` on name or alias, ignoring case and whitespace; `needsAttention(cost)` for a missing date, amount, supplier or VAT treatment. 4b is left out until part 2 adds it to the BTW sums; offering it now would give wrong figures.

**Router (`src/trpc/routers/costs.ts`), all `protectedProcedure`, scoped by `ctx.userId`:**
- `entries.create/update/delete`. The supplier is matched on name or alias, otherwise created. Year and quarter come from the date via `amsterdamYear/Quarter`; money goes through `toCents`. Validation: a real date at most a year ahead, amounts within ±100,000 (credit notes are negative), `none` requires VAT 0.
- `create` returns `CONFLICT` for the same supplier, date and amount unless `allowDuplicate` is set; the form then asks "Save anyway?".
- `suppliers.list/update/merge`. Merge moves the costs, adds the old name and aliases to the target and deletes the empty source, in one transaction.
- Remove `costs.sync` and `costs.connection`. Remove `invoiceUpload.confirm`; upload saves through `costs.entries.create`. `parse` stays, with `vatSection` limited to `5b` or `4a` in `src/lib/api/claude.ts` and left empty when unclear.
- Delete `src/lib/api/notion.ts`, `notion-costs.ts`, `src/lib/finance/sync.ts` and its test, since nothing uses them any more. Git keeps them.

**UI (English strings, shadcn, semantic colours, usable at 390 px):**
- `src/components/costs/cost-form.tsx`, built from `InvoicePreviewForm`: supplier with suggestions (choosing one fills in category and VAT treatment), date, amounts, VAT treatment, category, description, remarks. Used for add, edit and upload review.
- `costs-dashboard.tsx`: **Add cost** replaces **Sync Now**; the Notion gate and "Last synced" go; a "Needs attention" filter is added. The saved filter gets a new key so old labels cannot hide costs.
- `costs-entries-list.tsx`: category, readable VAT label, attention badge, edit and delete (with confirmation) per row.
- Finance → Settings: a **Suppliers** card (rename, defaults, merge) replaces the Notion card. The Home card text loses "synced from Notion".

## Risks
- **The last import can delete or overwrite local rows.** Covered by the comparison, the backup and the stop rule. The existing 20% guard stays on and `force` is not used.
- **One-way switch:** later edits in Notion no longer reach the app. Stop using the Notion costs page once this is done. Notion itself is not changed or deleted.
- **Local only.** Costs added locally are not on Neon. Neon needs its own decision at go-live (most likely copying the local database over), with a backup and your go-ahead.
- **Deleting a cost is permanent**, as with hours; only the daily backup can bring it back. Part 2 blocks it for filed quarters.
- **USD invoices** still get Claude's approximate euro amount until currency support is added, so check that amount in the form.
- **Rollback:** restore the backup from step 2 or 4 and check out the previous commit.

## Verification
- `npm run lint`, `npm run type-check`, `npm run format:check`, `npm run test:run`, `npx playwright test` (port 3088 free): all pass.
- Migration, before and after: same number of costs, same total excl. VAT and VAT, and **the same BTW figures for every quarter**. `bun db:migrate:status` is up to date.
- `__tests__/lib/costs-shared.test.ts`: supplier matching (alias, case, whitespace, no match) and `needsAttention`.
- `__tests__/trpc/costs.test.ts`: create without a Notion id, year and quarter at year boundaries, existing or new supplier, duplicate refused and then allowed, `none` with VAT refused, another user's rows invisible, merge moves everything, BTW sums per quarter.
- `__tests__/lib/claude.test.ts` and `__tests__/trpc/invoice-upload.test.ts` updated. `signed-out.spec.ts` and `wrong-account.spec.ts` call `costs.entries.list` instead of the removed `costs.connection.get`.
- `tests/costs.spec.ts` at 390 px: add, edit and delete a test cost under its own test supplier, no sideways scrolling, no console errors. It cleans up both the cost and the supplier in `finally`.
- One real invoice upload is yours to try: it sends the file to Claude and uses your API key.

## Steps
1. Compare Notion with the local costs, read-only, and report the new, changed and missing rows; stop and ask if any local row would be deleted.
2. Run `bun db:backup`, then run the existing cost sync once against the local database and confirm the row count matches Notion.
3. Record the baseline (cost count, totals, BTW figures per quarter) and list all supplier names with their proposed supplier, category and VAT treatment in this plan.
4. Edit `prisma/schema.prisma`, create the `costs` migration with its data step, review the SQL, and test it on a throwaway copy of the local database.
5. Run `bun db:backup`, apply with `bun db:migrate` locally, run `bun db:generate`, and confirm the baseline is unchanged.
6. Add `src/lib/finance/costs-shared.ts` with unit tests.
7. Add cost create, update and delete plus supplier list, update and merge to the `costs` router, with router tests.
8. Remove the cost sync, the Notion connection procedures, `invoiceUpload.confirm` and the unused Notion and sync files; limit the VAT values Claude can return and update the affected tests.
9. Build the shared cost form and use it for add, edit and invoice upload review.
10. Update the costs dashboard and list: Add cost, edit, delete, categories, VAT labels, the Needs attention filter and the new saved-filter key.
11. Replace the Notion settings card with the Suppliers card and correct the Home card text.
12. Add `tests/costs.spec.ts`, update the two auth specs, and run lint, type-check, format check, unit and Playwright tests until all pass.
13. Review the costs, form and suppliers screens in the browser at 390 px and desktop width and fix layout problems.
14. Update `CLAUDE.md`, `README.md` and the pivot plan to say costs live in the app, and list the remaining parts.

## Results of steps 1–3 (30 December 2026)
- **Comparison:** Notion 65, local 65. New 0, changed 0, missing 0. The newest cost in Notion is also 6 July 2026.
- **Last import:** 65 synced, 0 deleted, all cost fields identical before and after. Backup: `personal_suite-20261230-143833.dump`.
- **Baseline totals:** 65 costs (64 with a date), €4,718.55 excl. VAT, €625.53 VAT.

| Quarter | Regular VAT (5b) | 4a amount | 4a VAT |
| ------- | ---------------: | --------: | -----: |
| 2025 Q1 |             7.63 |    285.41 |  59.94 |
| 2025 Q2 |            41.31 |     53.36 |  11.21 |
| 2025 Q3 |           314.48 |     69.39 |  14.57 |
| 2025 Q4 |           152.48 |    120.65 |  25.34 |
| 2026 Q1 |            92.60 |    665.87 | 139.83 |
| 2026 Q2 |             8.16 |    502.16 | 104.94 |
| 2026 Q3 |             1.13 |     64.19 |  12.86 |

| Supplier                   | Spellings in the data                         | Costs | Category                | VAT treatment |
| -------------------------- | --------------------------------------------- | ----: | ----------------------- | ------------- |
| Anthropic                  | Anthropic; Anthropic, PBC; Anthropic, PBC (1) |    26 | Software and AI         | 4a            |
| OpenAI                     | OpenAI                                        |    13 | Software and AI         | 4a            |
| Notion                     | Notion                                        |     2 | Software and AI         | 4a            |
| TransIP BV                 | TransIP BV                                    |     1 | Software and AI         | 5b            |
| Skool                      | Skool; Skool.com Inc.                         |     7 | Learning                | 4a            |
| e-Boekhouden               | e-Boekhouden; SkillSource (e-Boekhouden.nl)   |     4 | Bank and administration | 5b            |
| Rabobank                   | Rabobank                                      |     1 | Bank and administration | none          |
| 123inkt                    | 123inkt (with and without trailing space)     |     2 | Office                  | 5b            |
| Desktronic                 | Desktronic                                    |     1 | Office                  | 5b            |
| Bol.com                    | Bol.com (with and without trailing space)     |     2 | Hardware                | 5b            |
| Belsimpel                  | Belsimpel                                     |     1 | Hardware                | 5b            |
| Coolblue B.V.              | Coolblue B.V.                                 |     1 | Hardware                | 5b            |
| EP: Mensonides             | EP: Mensonides                                |     1 | Hardware                | 5b            |
| Lenovo                     | Lenovo                                        |     1 | Hardware                | 5b            |
| Print API (Galeri.nl B.V.) | Print API (Galeri.nl B.V.)                    |     1 | Other                   | 5b            |

The empty "Unnamed" row gets no supplier; it and the Rabobank cost (no VAT label) show under "Needs attention".
