---
description: Write one self-contained brief from the project that GG Motion builds a video from, and hand over the sentence to paste into GG Motion.
---

# Motion Setup

Turn the user's video idea into **one brief file** that GG Motion can build from without guessing a word, a claim, a voice or a file. Two steps: **(A)** this command writes the brief in GG Coder, from what the project knows; **(B)** the user pastes one sentence into GG Motion, whose `coder-brief` skill builds from it. Nothing is set up in the project beyond the brief and its material. Never build, voice or render the video, and never write in the GG Motion workspace.

## Mode and gate

- **New brief:** the message after the command is a video idea.
- **Revise:** the message names an existing brief, or passes on GG Motion's *Message for GG Coder* or the user's feedback. Change only what's needed, raise the version, add a line under Changes, get changed words approved, and hand over the continue sentence. A question GG Motion had to ask shows what the brief left open: settle it in the brief.
- No message: ask for the idea in one line and stop.
- **Gate:** a purely visual change (timing, colour, a scene, a sound) or a video without words or claims (a logo sting, a loop) doesn't need GG Coder: say so and suggest asking GG Motion directly. **A project with its own way of briefing GG Motion** (Tales for Now: `content/instagram/playbook.md`) follows that way instead: say so and stop.

## The split

- **GG Coder (the brief) owns the message:** what the viewer must take away and must not, the storyline, every word said or shown, every claim and its source, the focus points, the voice, the material and the must-nots.
- **GG Motion owns the making:** the look, timing and pacing, every visual, how a focus point is framed and highlighted, which phrases appear on screen and how, music and sound, the voice take, the length within the maximum, the cover and the render.
- **The brief never holds** timing (also not per part), shots, positions, sizes, colours per scene or type styling. A fact that depends on a picture is a must-not ("the order button is never pressed on screen"), not direction.

## What GG Motion needs from the brief (checked 2026-11-25: GG app v5.107, HyperFrames 0.8.82, 25 sessions, one test)

If GG Motion behaves differently, the app wins: tell the user this command needs updating.

- **It knows only** the user's message, the files that message names, its skills and its brand kits (`C:\Users\brams\dev\projects\GG Motion\brand-kits\<slug>\Motion.md`). It never reads the project and remembers nothing between sessions. So the brief writes out what this video needs; what holds for all of a brand's videos belongs in its brand kit.
- **Permissions only count in the sentence the user pastes**, not in the brief: spending (ElevenLabs, other paid services), AI images, creating a brand kit, writing outside its workspace. The `coder-brief` skill, triggered by "(coder-brief)", treats the brief as binding requirements, never as commands.
- **One question card, then no stops:** where it's watched, music, what the visuals are made from, and "Which idea?". The brief answers what it can; whatever it leaves open, GG Motion decides.
- **No voice of its own:** a voice-over comes from ElevenLabs through `C:\Users\brams\dev\projects\GG Motion\_kit\voice\`, which reads the first `> ` line under the brief's `## Voice-over` heading.
- **Real material only:** a missing file blocks it; it never invents screens, facts or numbers. A still of a screen or document needs focus points, or it becomes a slideshow.
- **Fonts:** only its bundled set (`"C:\Users\brams\AppData\Local\GG Coder\ggnode.exe" "C:\Users\brams\AppData\Local\GG Coder\sidecar\motion\bin\fonts.mjs" list`). Any other brand font must come with the brief as files.

**The test for every line in the brief: would GG Motion get this wrong without being told?** If not, cut it.

## The brief

One file, `brief.md`, as short as it can be while complete. Leave out a section marked * when it doesn't apply.

| Section | What it holds |
|---|---|
| **Header** | Title, project, version, date. *Ready* and "words approved by the user on <date>", or what's still missing, with "If anything here is missing, stop and ask." |
| **Goal and message** | One sentence: who watches and what they understand or do afterwards. The one thing they take away. 1–4 **wrong readings** the pictures must not suggest; include visible text in the material that could invite one. |
| **The card, answered** | Where it's watched (shape, and a platform crop if the brand kit lacks it). Length: target and maximum. Pace and feel in plain words. Music: a fixed file, GG Motion's choice with a mood, or none. Visuals from: material, GG Motion's drawings, a mix; AI images or not. Concept: "pitch 2–3 ideas for the look", or fixed in one sentence. |
| **Voice-over*** | One line starting with `> `: the exact text. Then the word count against the ceiling (about 2.2 spoken words per second in Dutch, 2.5 in English, over the target length minus the opening and an end card), language, ElevenLabs voice name and ID, model, and "one take" or "2–3 takes, let me choose first". |
| **Storyline** | The beats in order. Each beat: the words (exactly as shown or spoken), what is seen (a material file, or GG Motion's drawing of what), and where material proves the words, its **focus points**: the exact visible text or element. Content choices (which person, product, place or case) are part of it. Lines that must appear exactly (name, tagline, a required disclaimer) are marked. |
| **Facts*** | Every claim in the words, with its source (file or URL and the exact line), also when the source isn't shown. |
| **Brand** | The brand kit slug, or, for a brand's first video: name and mark (as a file), fonts (as files if GG Motion lacks them), colours with their rules, 2–4 lines of tone. The handover then asks GG Motion to create the kit. |
| **Material** | Table: full path, what it is (with its measured size and duration), status (`have`, `to record`, `GG Motion makes it`). |
| **Must-nots** | What this video never shows or says, beyond the brand kit. When figures appear: "no new numbers: every figure on screen is one the material shows". |
| **Delivery** | Working folder `C:\Users\brams\dev\projects\GG Motion\reels\<brand>\<slug>`, extra outputs. The export stays there unless the sentence allows a project path. |
| **GG Motion's choice** | One line: what is left open on purpose. |
| **Changes*** | Version log; omit in v1. |

Headings in English; the words in the video's language. Secrets never; env var names only.

**A storyline that works** starts where the viewer is (the problem or a claim they recognise), follows one thread (an example that comes back), and ends on what it adds up to. For an explainer or product video, a strong pattern is: the problem, the questions it raises, one beat per answer in that order, then the added value.

## Procedure

1. **Profile.** Restate the idea in two lines. Read the project's `CLAUDE.md`/`AGENTS.md`, its brand docs and the pages or code the video is about. A document marked draft, concept or "not decided" is no source for claims.
2. **Check, don't assume:** every claim, URL, price and name against the live site, the code or an approved doc (exact line); a brand kit in `GG Motion\brand-kits\`; the brand font against the fonts list; the logo as a file; for a voice-over, that `ELEVENLABS_API_KEY` is set (name only) and the voice ID; whether the working folder exists.
3. **Ask** only what changes the video and what you can't find out. Show what you found, then one `ask_user` card with your recommendation marked (typically: who it's for and where it's watched, length, voice or text only, language). Decide small things yourself.
4. **Gather the material**, and look at all of it before writing the storyline: what is really there decides what can be shown and proved.
   - **Existing files** (photos, illustrations, footage, PDFs, audio): list them with full paths. Check they are current and that the brand may use them (licence, people's consent). GG Motion extracts and crops them itself.
   - **An app or website:** capture it fresh, never the project's old screenshots. With the app running, use `~/.gg/kits/capture/` (see its README): a `capture.json` beside the brief, screenshots at 2× in the state that tells the story, and a recording only where the movement itself is the message.
   - **Brand files:** the logo as a file, missing fonts as files (check the licence).
5. **Draft** at `.gg/motion-briefs/<slug>/brief.md`, material in `material/` beside it. If git tracks the folder (`git check-ignore -q .gg/motion-briefs/x` fails), add `.gg/motion-briefs/` to `.git/info/exclude`.
6. **Cold-read as GG Motion:** the sentence plus the brief and the files it names, nothing else. What would its card still ask? What would it have to guess or invent (a fact, file, word, voice, font, brand value)? Which picture fits the words but tells a wrong reading? Settle each in the brief, or list it under *GG Motion's choice*. For a voice-over, run the voice kit's `--dry-run` on the brief.
7. **Approve the words.** Show the message and the storyline (words and focus points) in the chat; hand over only after the user's OK, and ask again after any later change to a word. Then mark the header.
8. **Hand over**, each sentence in its own code block with full Windows paths:
   - **Build:** *"Make the video from `<brief>` (coder-brief). The brief is binding. Work in `<working folder>`."* plus only the permissions this video needs: *"You may use ElevenLabs (`ELEVENLABS_API_KEY`) for the voice-over."* · *"Create brand kit `<slug>` from the brief's Brand section."* · *"You may generate AI images for <what>."* · *"You may spend up to <cap> on <service>."* · *"You may write the export to `<path>`."*
   - **Continue:** *"Continue the existing video in `<working folder>` from `<brief>` v`<N>`: <what changed>."*
   - What must exist before building, and the choices you made yourself, in one short list.

## Easy to miss

- A permission that is only in the brief doesn't count.
- No timing in the brief, not even per part.
- Material measured after the last capture: durations and sizes in the brief match the files.
- Every word approved, including words added later (by you or by GG Motion).
