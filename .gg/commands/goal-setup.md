---
description: Draft a new GG Goals goal (name, goal, context, instructions), or review an existing one, so a goal agent can run it unattended. Interview, check facts, write, cold-read, measure, then hand over copy-ready fields.
---

# Goal Setup

Turn the user's idea into a GG Goals goal that GG Goals can carry out while the user is away, or review an existing goal. The output is copy-ready fields plus short briefing notes. Never create, start or change a goal yourself: the user does that in the Goals screen.

## Mode

- **A, new goal:** the message after the command is an idea.
- **B, review:** the message names a goal in `~/.gg/goals/<id>/`. Read its `goal.json` and `MEMORY.md`. The decisions, corrections and questions recorded there show what the goal left out: turn them into concrete improvements. Once a goal exists, only **Instructions** and **Context** can change; anything that needs a different Goal becomes a lesson for the next goal.
- No message: ask for the idea or goal id in one line and stop.

## Gate: is a goal the right tool?

A goal suits work the user wants done while away: research plus building, several parts or many files, more than about an hour. If it's quick, connected work for one normal GG Coder session and the user doesn't need to be away, say so and recommend a plain session. Go on if the user still wants a goal.

## How GG Goals works (checked 2026-11-12 in the GG app, v5.97)

If the app rejects a limit or behaves differently, the app wins: tell the user this command needs updating.

| Field | Limit | Use |
|---|---|---|
| Name | 15 chars | Label and folder `~/.gg/goals/<slug>`. Fixed once the goal exists. |
| Goal | 2,000 chars | Shown every turn under "Goal:". Fixed once the goal exists. |
| Context | 20 absolute paths | Attached folders are the only places the agent and its workers may write, and their `CLAUDE.md`/`AGENTS.md` load automatically. Files are read-only, have no length limit, and the agent sees only their path. Paths must exist. Editable later. |
| Instructions | 4,000 chars | "Standing instructions … override your own defaults." Editable later. |

Without being told, GG Goals already:
- holds a briefing (reads the context, sums up the goal, asks what it needs, waits for "Start the goal now"), and writes decisions to `MEMORY.md`
- after the start, asks only when it is blocked on a decision only the user can make, and settles small choices itself
- never branches, commits, pushes or opens PRs; never installs globally, logs in or changes the machine; leaves changes in place for review
- works alone unless the work splits into big independent parts, and sizes its own team
- proves work with the narrowest check, gives one fix round per task, and never calls something done unchecked
- follows the attached projects' `CLAUDE.md`/`AGENTS.md`

**The test for every line you write: would GG Goals get this wrong without being told?** If not, cut it. Write only what is specific to this goal, plus deliberate overrides of the defaults above (for example "commits and pushes ARE allowed", "preview deploys only").

## What goes where

Be precise on the WHAT and leave the HOW open. Fix the result, scope, "Done when", limits and the user's decisions; leave steps, file names, order, team size and wording to the agent.

- **Goal:** the result in 1–3 sentences; scope in and out; the deliverable and where it goes; phases only where order matters; approval points. Ends with "Done when:" as checks. Use commands that exist in the project's manifest or CI. In a new project, name the checks the goal must set up (lint, type-check, tests, build).
- **Go/no-go:** if one condition decides the whole goal, add a first phase that checks it, and let the user choose a **hard gate** (stop if it fails) or a **soft gate** (report and carry on).
- **Instructions:**
  - read-first documents, and which one wins on conflict
  - what may change directly and what is only reported
  - Never rules: legal, money, production, accounts, prices
  - git and deploy overrides
  - a budget with a hard cap for anything paid
  - "never weaken a check or skip a test"
  - when to ask the user
  Every rule must be one the agent can apply. Add a short reason only where a rule is non-obvious. Anything the user may adjust mid-goal belongs here, not in the Goal.
- **Context:** always the project folder, plus brief or spec files.
- **Brief file**, when the content doesn't fit: put the long material in a markdown file, attach it, and say in the Goal or Instructions that it is **binding and must be read first**. Prefer this over squeezing to the limit.
- **Briefing notes:** only what is personal or easier to say than write. Every decision made during `/goal-setup` must land in the fields or the brief, or the goal agent will ask again.
- **Language:** write the fields in English, as in the user's earlier goals, unless asked otherwise. The language of the work itself (for example Dutch site copy) is a rule in Instructions.
- **Secrets:** never in fields, drafts or briefs; refer to env var names only. If the user pastes a secret, set it as a user env var instead, and suggest changing it later because it is now in the chat history.

## Procedure

1. **Profile.** Restate the idea in two lines. Read the project's `CLAUDE.md`/`AGENTS.md`, its manifest and CI, and the docs that bear on the goal. Read 1–2 earlier goals in `~/.gg/goals/*/goal.json` for tone and phrasing only, not their length or method. If the project has its own conventions for goals, they win over this template.
2. **Check, don't assume.** Your assumptions and README or doc claims are hints until confirmed. Verify:
   - the tools and logins the goal needs (`gh auth status`, `vercel whoami`, `which <tool>`)
   - that the folders exist
   - outside facts (terms, prices, availability) from the official source, with URL and date read
   If something can't be confirmed, propose a go/no-go phase.
3. **Ask** only what changes the outcome and what you can't find out yourself. Show what you found first, then ask one `ask_user` card: your recommendation marked, room for the user's own answer, no repeat of the options in prose. Decide small things yourself and state them.
4. **Draft** in the project at `.gg/goal-drafts/<name>/` (`goal.txt`, `instructions.txt`, optional `brief.md`). Writing outside the project is blocked by default. If git tracks that folder (`git check-ignore -q .gg/goal-drafts/x` fails), add `.gg/goal-drafts/` to `.git/info/exclude`. The brief moves to its real place only once the user agrees.
5. **Cold-read.** Read the draft as the goal agent: these fields, the attached files, nothing else. List the questions it would ask in the briefing. Answer each now in the fields or brief, or keep it deliberately as a briefing note.
6. **Measure** with `wc -m`: under 2,000 and 4,000 with some headroom. If over, cut lines that fail the test above first, then move material to the brief, and only then shorten wording.
7. **Self-check** against the checklist. If the draft (or, in Mode B, the goal) is already sound, say so. No findings is a good outcome; don't pad.
8. **Hand over.**
   - Name, Context, Goal and Instructions, each in its own code block with character counts. In Mode B, show only what changes and where.
   - What must exist or be set up before creating the goal: folders, env vars, logins, restarting GG Coder.
   - Where the goal will pause for the user's approval.
   - Whether a cheaper worker model (a goal setting) makes sense.
   - The briefing notes.

## Checklist

- [ ] A goal is the right tool (Gate).
- [ ] Measurable result; scope in and out; "Done when" with real or to-be-created checks.
- [ ] Every costly or irreversible action is allowed explicitly or forbidden: commit, push, deploy, production, payments, accounts, DNS.
- [ ] Any paid service has a hard budget cap.
- [ ] There's a fix-versus-report rule wherever existing work is touched.
- [ ] Checks are never weakened.
- [ ] Approval points are named, plus a hard or soft gate where relevant.
- [ ] Every line passes the test; no defaults, no project rules, and no method repeated.
- [ ] Outside facts are confirmed with source and date.
- [ ] The cold-read leaves no open question except deliberate briefing notes.
- [ ] The project folder is attached; the brief is attached and called binding.
- [ ] Limits are met: Name ≤ 15, Goal ≤ 2,000, Instructions ≤ 4,000. No secrets anywhere.
