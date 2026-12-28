# Pivot: the app is the source of truth, Notion is only for registering

The main direction for this project. Google login (`step2-google-login.md`) and the hosted setup (`step3-hosted-db-vercel.md`) exist to make it possible; they are prerequisites, not the goal. Written 2026-12-28 from the user's own words in the session. No code for the pivot itself exists yet.

## What the user wants

- **The app is the source of truth for everything**, not only cost invoices. Notion stops being the system of record.
- **Notion is only a way to register things.** Today that means hours: the user logs hours in Notion, simply and plainly, sends them to the app, and does everything else (revenue, costs, VAT, invoices, pushing to Simplicate) in the app.
- **Open question the user raised:** cut Notion out completely and register hours directly in the app, ideally usable from a phone. Not decided; the user asked whether it is a good idea.

## Decisions so far

- **Database:** Neon. The user wants to use it more often and has the `neon` CLI installed. (Done: project `damp-dawn-99176905`, see `step3`.)
- **Sign-in to the hosted app:** Google, one allowed account. (Done in code, see `step2`; production credentials still pending.)
- **Invoices stay stored locally on the user's PC** in a predefined folder. The folder path is **to be defined later**.
- **Invoice workflow:** the user mostly works on desktop. Invoices arrive by email, are saved into that folder, and the app takes it from there after a **manual push/trigger** by the user. No automatic watching was asked for.

## What this changes in the current code (not done yet)

- **Notion as source of truth today:** the `revenue` and `costs` routers sync from Notion and mirror it, including the mass-delete guard (`src/lib/finance/sync.ts`) which assumes Notion is right and the DB a copy. Once the app is the truth, a sync must not delete or overwrite app data; it should only import new hours.
- **Invoice upload** (`invoiceUpload` router) writes to Notion and to local `CostEntry`. Under the pivot the write to Notion goes away and the file lives in the local folder.
- **Credentials/env:** `NOTION_API_KEY` stays only while Notion is used for hours; it goes away if hours are registered in the app.
- **Hours registration in the app** (if Notion is cut out entirely) needs a phone-friendly entry screen, so the hosted app matters more.

## Tension to resolve before building the invoice part

The app is going to run on Vercel, but invoices are meant to stay in a folder on the user's PC. A hosted function cannot read a local folder, and Vercel rejects request bodies over 4.5 MB (the reason for the 3 MB upload limit). So the "app takes it from there" step needs something on the PC: a small local tool or a locally running instance that reads the folder and hands the extracted data (and where the file lives) to the hosted database. Options to weigh later: a local CLI/script triggered manually, or running the finance/invoice pages locally against the same Neon database. The folder path and this choice are open; do not assume either.

## Suggested order

1. Finish hosting: Google credentials, production deploy, limits re-check (`step3` steps 14-16).
2. Decide whether Notion is cut completely or kept only for hours.
3. Make the sync non-destructive / import-only (or remove it), then drop the Notion write from invoice upload.
4. Settle the local invoice folder and how the app picks files up.
5. If Notion goes: build hours entry in the app, mobile-friendly.

Each of these needs its own plan before code.
