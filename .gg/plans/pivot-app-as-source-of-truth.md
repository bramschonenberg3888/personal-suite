# Pivot: the app is the source of truth, Notion is cut out

The main direction for this project. Google login (`step2-google-login.md`) and the hosted setup (`step3-hosted-db-vercel.md`) exist to make it possible; they are prerequisites, not the goal. Written 2026-12-28 from the user's own words in the session. No code for the pivot itself exists yet.

## What the user wants

- **The app is the source of truth for everything**, not only cost invoices.
- **Notion is cut out completely.** The user registers hours directly in the app (decided later in the same session; the first idea was to keep Notion only for logging hours and send them over). Everything else (revenue, costs, VAT, invoices, pushing to Simplicate) is also done in the app.
- **Hours entry should work on a phone**, since the user wants to be able to register hours from it.

## Decisions so far

- **Database:** Neon. The user wants to use it more often and has the `neon` CLI installed. (Done: project `damp-dawn-99176905`, see `step3`.)
- **Sign-in to the hosted app:** Google, one allowed account. (Done in code, see `step2`; production credentials still pending.)
- **Invoices stay stored locally on the user's PC** in a predefined folder. The folder path is **to be defined later**.
- **Invoice workflow:** the user mostly works on desktop. Invoices arrive by email, are saved into that folder, and the app takes it from there after a **manual push/trigger** by the user. No automatic watching was asked for.

## What this changes in the current code

_Update 30 December 2026: done for hours, invoices and costs; see the suggested order below for what is left._

- **Notion as source of truth today:** the `revenue` and `costs` routers sync from Notion and mirror it, including the mass-delete guard (`src/lib/finance/sync.ts`) which assumes Notion is right and the DB a copy. Once the app is the truth, a sync must not delete or overwrite app data; it should only import new hours.
- **Invoice upload** (`invoiceUpload` router) writes to Notion and to local `CostEntry`. Under the pivot the write to Notion goes away and the file lives in the local folder.
- **Credentials/env:** `NOTION_API_KEY` and the `NotionConnection` table go away once Notion is removed.
- **Hours registration in the app** needs a phone-friendly entry screen (a new feature), which is why the hosted app matters.
- **Existing data:** the 506 revenue and 65 cost entries came from Notion. They stay in the database and become the app's own records; Notion ids on them lose their meaning. A final import from Notion before cutting it is worth considering so nothing registered there is lost.

## Tension to resolve before building the invoice part

The app is going to run on Vercel, but invoices are meant to stay in a folder on the user's PC. A hosted function cannot read a local folder, and Vercel rejects request bodies over 4.5 MB (the reason for the 3 MB upload limit). So the "app takes it from there" step needs something on the PC: a small local tool or a locally running instance that reads the folder and hands the extracted data (and where the file lives) to the hosted database. Options to weigh later: a local CLI/script triggered manually, or running the finance/invoice pages locally against the same Neon database. The folder path and this choice are open; do not assume either.

## Suggested order

1. Finish hosting: Google credentials, production deploy, limits re-check (`step3` steps 14-16).
2. ~~Build hours entry in the app, mobile-friendly, so Notion is no longer needed for registering.~~ **Done in code (`step4-hours-entry.md`).** Applied to the local database only: take a hosted backup and run `bun db:migrate` against Neon (migration `3_hours_entry`) before deploying, and phone use needs step 1. The revenue import from Notion is now create-only. ~~Next blocker: invoicing in the app.~~ **Done in code (`step5-invoices.md`).** Invoices are their own `Invoice` records made from hour entries (draft, send, paid, void; number assigned on send), the 39 existing Notion invoices were migrated, and the revenue import from Notion is removed. Applied to the local database only (migration `4_invoices`): take a hosted backup and run `bun db:migrate` against Neon before deploying. Costs followed in step 6, see below.
3. ~~Costs in the app.~~ **Part 1 done in code (`step6-costs.md`).** The last import from Notion ran on 30 December 2026 (65 costs, nothing new or missing). Costs and suppliers are entered and edited in the app, and nothing reads or writes Notion any more; stop using the Notion costs page. Applied to the local database only (migration `5_costs`): Neon still needs migrations 3, 4 and 5, or a copy of the local database, with a hosted backup first. **Remaining parts, each with its own plan:** (2) VAT quarter check, 4b and "Mark as filed" with a lock; (3) recurring costs and the new overview; (4) invoice folder inbox (item 4 below); (5) drop `NotionConnection`, `NOTION_API_KEY`, `@notionhq/client` and the dead `invoiceNumber`/`invoiceDate`/`invoiceStatus` columns of `RevenueEntry`. Also not done yet: original currency and exchange rate, file names, investment label.
4. Settle the local invoice folder and how the app picks files up.

Each of these needs its own plan before code.
