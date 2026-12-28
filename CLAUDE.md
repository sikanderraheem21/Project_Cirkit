@AGENTS.md

# Cirkit

Free, not-for-profit electronics learning platform for secondary-school students in low-income and rural
communities (focus on girls), built for a hackathon. Students go **Plan → Learn the parts → Wire → Code →
Simulate → Build for real**, helped by AI agents that test and fix their own circuit in a simulator, with
volunteer mentors for anything unsure or safety-related.

**The full product brief is [docs/brief.md](docs/brief.md). Read the relevant section before starting a milestone.**

- [docs/scope.md](docs/scope.md) is the scope the team submitted (the hackathon report).
- [docs/requirements.md](docs/requirements.md) tracks every requirement (FR ids, milestone, status). When
  work changes a requirement, update its Status and Notes in the same commit. Its "Open questions" list
  where the report and the brief differ: ask the team, do not guess.
- [docs/structure.md](docs/structure.md) is the folder map (loaded below): what lives where and where new
  work goes. Put new files where it says, and update it in the same commit when you add a folder.

@docs/structure.md

## Working agreement (from the team)

- Start each milestone with a short plan (files, decisions, risks) and **wait for approval** before large changes.
- **Ask before adding a dependency**, and say why it is needed.
- Ask instead of guessing on product decisions.
- Small typed components, no `any`. Validate every external input and every LLM output with Zod.
- Unit tests for: safety checker, redaction, netlist utilities, agent tool handlers.
- **Do not run tests on your own.** After a change, run only `pnpm typecheck` and `pnpm lint`. Run unit
  tests (`pnpm test`), Playwright (`pnpm test:e2e`) or the full `verify` skill only when your human asks,
  and never install browsers or other tools to do it. Still write the tests the rules ask for. This
  overrides the "run verify" steps in the skills.
- Commit in small steps with clear messages.
- Student-facing copy: short sentences, no jargon, friendly, always explain _why_.

## Working in parallel (several people, several Claude sessions)

Everyone pushes to `main`, and each person's Claude knows only what is in this repo. The repo is the
shared memory, so keep it true.

1. **Sync first.** At the start of a session and before every commit: `git fetch origin`, then rebase or
   fast-forward onto `origin/main`. If this file, `docs/` or `.claude/skills/` changed, read the diff
   before doing anything else.
2. **Claim before you build.** Check "Who is on what" at the end of this file. If someone else has the
   area, do not touch its files; tell your human. Otherwise add your line, commit it alone
   (`Claim: <area>`) and push before writing code. Remove the line in the commit that finishes the work.
3. **One home per fact.** Never restate a fact in a second file; link to it.

   | Fact                                          | Its one home                 |
   | --------------------------------------------- | ---------------------------- |
   | What we promised                              | `docs/scope.md` (never edit) |
   | What is done, partly done, not started        | `docs/requirements.md`       |
   | Which folder things go in                     | `docs/structure.md`          |
   | Screens, data model, milestones               | `docs/brief.md`              |
   | Rules, stack facts, decisions, who is on what | this file                    |

   If two files disagree, this file wins, then `requirements.md` and `structure.md`, then the brief.
   Fix the one that is wrong in the same commit.

4. **Decisions are written down once.** Before choosing a library, pattern, name, model or product
   behaviour, check "Decisions" at the end of this file. If it is there, follow it. If it is not, and it
   affects anyone else's work, ask your human, then add a dated line. Never quietly reverse a line:
   replace it only when a human says so, and say so in the commit message.
5. **Team rules live here, not in private memory.** When your human gives a rule the others should follow
   too, put it in this file (with their OK), not only in your own memory or notes.
6. **Touch shared files lightly.**
   - `messages/en.json`, `messages/ur.json`: one namespace per screen. Add or change only your own
     namespace. Never reorder or reformat the file.
   - `prisma/schema.prisma`: one person at a time (claim it). Never edit a migration that is on main;
     write a new one.
   - `package.json`, `pnpm-lock.yaml`: a new dependency needs a human's yes and a line in Decisions. On a
     lockfile conflict, take main's version and add yours again; do not merge it by hand.
   - `components/ui/`, `app/globals.css`, and `lib/` modules other code calls: add to them. Do not change
     what exists (props, exports, token values) without telling the humans.
   - This file and `.claude/skills/`: change a rule only with a human's yes. The "Now", "Decisions" and
     "Who is on what" parts are the exception.
7. **Small commits, pushed often.** Stage only the files of your step. No reformatting or refactoring of
   files outside your claim. Never force-push. On a merge conflict in a file you did not claim, stop and
   ask; do not pick a side.

## Non-negotiables

- The Claude API key never reaches the browser; all LLM calls are server-side.
- Safety checks are deterministic code (`lib/safety`); the LLM may explain, never be the only check.
- No student personal data in prompts: circuit, code, project text and age band only.
- Low voltage DC only; mains is blocked. Verified parts only.
- Redact contact details (incl. Pakistani phone formats) from messages; originals for moderators only.
- No ads, no tracking scripts, no emoji as icons (use lucide-react).

## Stack notes (versions differ from older docs)

- **Next.js 16** (App Router, Turbopack, `cacheComponents: true`). Middleware is `proxy.ts`. Read
  `node_modules/next/dist/docs/` before using an API you are unsure of.
- **i18n**: next-intl 4. Root layout is `app/[locale]/layout.tsx`; the locale is read with `next/root-params`
  (see `i18n/request.ts`), not the deprecated `setRequestLocale`. Strings live in `messages/{en,ur}.json`
  and a unit test checks both files have the same keys. Use `Link`/`useRouter` from `@/i18n/navigation`.
  Urdu is RTL: use logical Tailwind utilities (`ms-`, `pe-`, `start-`, `rtl:`), never `ml-`/`left-`.
- **Tailwind v4**: design tokens are in `app/globals.css` under `@theme` (there is no `tailwind.config.ts`).
  Use token utilities (`bg-paper`, `text-ink`, `bg-ws-panel`, `shadow-signature`), not raw hex values.
  `lime` is a fill colour only, never text on white.
- **Prisma 7.10** (pinned; Prisma 8 has no matching client yet) with the better-sqlite3 driver adapter.
  Config in `prisma.config.ts`; client generated to `lib/generated/prisma` (git-ignored, run
  `pnpm db:generate`). Import the client from `@/lib/db`. All models: UUID ids, timestamps, `deletedAt`.
  When `TURSO_DATABASE_URL` is set (Vercel), `lib/db.ts` uses Turso through `@prisma/adapter-libsql`
  instead of the local file. Production deploys apply new `prisma/migrations` to it automatically (the
  `vercel-build` script runs `pnpm db:turso` before building, and a failed migration stops the deploy), so
  migrations must be additive: add columns or tables, never drop or rename in the same release.
- Package manager: **pnpm**. Build scripts allowed are listed in `pnpm-workspace.yaml`.
- **AI**: `@anthropic-ai/sdk` 1.25 is in `package.json`; the tutor and the agent loop call it (server only). Model IDs come from
  `AGENT_MODEL_MAIN` and `AGENT_MODEL_FAST` in `.env`, never hard-coded. Read Anthropic's current docs for
  the exact calls before writing agent code; do not write SDK calls from memory. The key lives only in
  `.env` (git-ignored, and `.claude/settings.json` stops Claude sessions from reading it).
- **Instant navigation** (Next 16.3+, `partialPrefetching`): never `await params` at the top of a page.
  Render the shared frame, and read params in a child inside `<Suspense>` (see
  `app/[locale]/library/[slug]/page.tsx`). Consequence: `notFound()` streams a not-found page with
  `noindex` but HTTP 200 (documented behaviour).

## Data and bundle rules

- **Parts and starter projects**: `data/parts/*.json` and `data/projects/*.json` are the source of truth,
  validated by Zod when `lib/parts` / `lib/projects` load (an invalid file fails the build). Pages read
  them directly (static, offline-friendly); `pnpm db:seed` mirrors them into SQLite for the agents.
  A new part needs: the JSON file, an import in `lib/parts/index.ts`, an image in `public/parts/`, and
  (if it can be placed on the canvas) a layout: add it to `scripts/build-part-layouts.mjs` and run it.
- Part images are a path in `image` (`/parts/<slug>.svg|png|jpg|webp`). 12 are realistic drawings from
  @wokwi/elements, pre-rendered to static SVG by `node scripts/render-part-images.mjs` (no runtime JS);
  breadboard, jumper wires, soil and water sensors and relay module are hand-drawn in the same style,
  and so are the robot's and drone's parts, the fan module and the LM35. The yellow and blue LEDs are
  the red LED's drawing with Wokwi's own colours (both are in the script, for the next run).
  Do not use the Wokwi web components on library pages: they add JavaScript.
- **Keep Zod out of client components.** Client code imports only Zod-free modules:
  `lib/parts/categories.ts`, `lib/parts/search.ts`, `lib/parts/try-it.ts`, `lib/i18n/localized.ts`,
  `lib/marketplace/limits.ts`, `lib/marketplace/shrink-photo.ts`, `lib/marketplace/feed.ts`,
  `lib/marketplace/categories.ts`, `lib/marketplace/filter.ts`, `lib/marketplace/conditions.ts`,
  `lib/marketplace/map-tiles.ts`, `lib/schematic/*`, `lib/moderation/redact.ts`, and `import type` from
  schema files.
  Importing a value from a `*schema.ts` file adds ~30 KB gzipped.
- First-load JS is ~200 KB gzipped, almost all framework baseline (React + Next + next-intl). Check
  any new client dependency against the 200 KB budget.
- Mixed Urdu + Latin runs (e.g. "20 mA") in `ur.json` are wrapped in Unicode isolates (U+2066 … U+2069)
  so they keep their order in right-to-left text. English fallback text gets `lang="en" dir="ltr"`
  via `components/ui/local-text.tsx`.

## Compiling and simulating (M2)

- `/api/compile` → `lib/compile/compile.ts`: refuses unsafe `#include`s, then serves a precompiled
  reference program from `fixtures/hex/manifest.json` (by source hash), else calls the compile service
  (`services/compiler/server.mjs`, plain Node, at `COMPILER_URL`). Its replies are Zod-validated.
  A unit test fails if a project's `referenceCode` changes without `pnpm hex:fixtures`.
- `lib/sim` is environment-free (no DOM, no Node APIs) so it runs in the Web Worker and in Node tests.
  `runScenario` judges test scenarios on the chip's pins, or against the wired circuit (bindings).
- Workspace (`/[locale]/workspace/[slug]`): the canvas draws the static part SVGs at the positions in
  `lib/canvas/layouts.json` (generated from Wokwi `pinInfo` by `node scripts/build-part-layouts.mjs`),
  with LED glow and buzzer overlays: no Wokwi runtime. State is a zustand store (`lib/workspace/store.ts`);
  derived logic (checks, sensor inputs, output states) is pure in `lib/workspace/circuit.ts`. The page
  passes localised, Zod-free part data (`lib/workspace/types.ts`). Circuits save to localStorage only
  after a change. Outputs are judged through the real wiring, so a miswired LED stays dark.

## Code editor and tutor (M3)

- The editor (`components/editor/code-editor.tsx`, CodeMirror 6, ~156 KB gzipped) is loaded with
  `next/dynamic` from `components/workspace/code-panel.tsx`; a read-only view shows the code meanwhile.
  Keep CodeMirror imports out of every other client module, or it lands in first-load JS.
- Edited code is saved per project in localStorage (`cirkit:code:<slug>`), only after a change.
  `data/sketches/blank.json` is the starter sketch for `/workspace/blank`; `pnpm hex:fixtures` compiles it too.
- Compile errors get a plain explanation from `lib/compile/friendly.ts` (regex rules, no AI), keyed to
  `workspace.friendly.*` strings. Add a rule with a real gcc message in `tests/unit/compile-friendly.test.ts`.
- Tutor: `/api/tutor/explain` → `lib/agents/tutor.ts`. Unchanged starter code gets a recorded explanation
  from `fixtures/demo/explain/` (matched by source hash); otherwise `lib/agents/claude.ts` asks
  `AGENT_MODEL_FAST` with structured output, unless `DEMO_MODE` is on (default). The answer is checked
  with Zod (shape, line numbers, lengths) and Urdu gets bidi isolates before anyone sees it. If a recorded
  sketch changes, update its fixture: a unit test checks the line numbers still point at code.

## Agent loop (M4)

- An idea typed on Home is planned on `/plan?idea=…` first (`components/agents/plan-flow.tsx`): how it
  works, the parts, then Build it together or Guide me. It runs the plan stage in the same store, and
  the lab (`/workspace/new?idea=…&how=build|guide`) carries on from that plan without asking again. An
  idea typed or spoken in the lab is still planned in the lab.
- On the plan page the student can type a change. It goes to the plan stage as `change` with the plan
  shown (`RunRequestSchema`), and a new plan comes back. The live planner revises for real; demo mode
  can only switch to another recorded project and says so when the change asks for anything else.
- Demo mode has six recorded builds: the plant alarm (with its D7 → D8 fix), the door alarm, the
  night light and the hot day fan (no scripted bug; they pass first time), the sumo robot and the drone. `demoProjectFor`
  in `orchestrator.ts` picks one from the idea's words; anything else gets the plant alarm.
- One stage per request: the lab POSTs its whole state to `/api/agents/run` (stateless, Zod-checked) and
  gets Server-Sent Events back (`say`, `plan`, `lab`, `test`, `choice`, `error`, `done`). The protocol is
  `lib/agents/run-schema.ts`; the server checks every event before sending it.
- `lib/agents/orchestrator.ts` runs a stage: demo mode (default) replays `fixtures/demo/agent-run/`;
  otherwise `lib/agents/live.ts` runs Claude (`AGENT_MODEL_MAIN`) with the tools in `lib/agents/tools.ts`
  through the SDK's tool runner. Tests never use the AI: compile, then simulate through the real wiring.
- The lab side is `lib/agents/run-store.ts` (zustand, Zod-free): it applies changes as they stream in,
  keeps undo snapshots and runs the next stage unless the student must choose. The AI tab
  (`components/agents/`) is loaded with `next/dynamic`, so keep it out of first-load JS.
- Next keeps the previous page mounted but hidden: only the `new` project's AI panel owns the run.
- Fix attempts are capped at 3 (`MAX_FIX_ATTEMPTS` in `lib/agents/lab.ts`), then a mentor is suggested.
- If you change the recorded run, keep its parts, wires and code matching the project's reference: a
  unit test checks them.

## Safety (M5)

- `lib/safety` is the one safety checker: `checkSafety(netlist, lookup)` → `pass | warn | block` with
  issues (rule, parts, values, and an English line for the AI). Pure and Zod-free: the lab runs it on
  every change (`components/workspace/safety-check.tsx`, part data from the page) and the server runs it
  with `libraryLookup` (`lib/safety/library.ts`).
- The agent loop's test stage runs it after the simulator: a block fails the run, and the test event
  carries the report. Live agents get `check_circuit_safety`. `unsafeIdea` stops mains and other
  dangerous ideas before any AI runs (`unsafeIdea` error).
- A new rule needs: the rule in `rules.ts`, its key in `SafetyReportSchema` (`run-schema.ts`), a
  `workspace.safety.rule.*` string in both languages that says why, and a unit test.

## Sign-in (M6)

- Students and volunteer mentors only. `/sign-in` → `/api/auth/sign-up` and `/api/auth/sign-in`
  (Zod in `lib/auth/schema.ts`, accounts in `lib/auth/accounts.ts`). Students use a made-up username
  (`User.username`); volunteers use email and become a `MENTOR` with a `MentorProfile` (unverified).
- The session is a signed, httpOnly cookie (`lib/auth/session.ts`, HMAC with `AUTH_SECRET`, 14 days, no
  server-side list). Passwords use Node's scrypt. Sign-in allows 10 tries per address and name, and 100
  per address, per 15 minutes.
- Read the session with `currentSession()` from `lib/auth/current.ts`, only inside `<Suspense>`, so the
  rest of the page stays prerendered (the header's `AccountMenu` does this).

## Mentors (M7)

- A signed-in student asks from the lab's Ask a mentor card (`components/mentor/ask-mentor.tsx`), offered
  after 3 failed fixes, on a safety block, or any time. The question carries a snapshot of the project
  (`ThreadContextSchema` in `lib/mentor/schema.ts`), never anything about the student. It is stored as an
  `Escalation` with a `STUCK` project and the AI's lines as an `AgentStep`.
- Who may see and do what is pure code in `lib/mentor/access.ts`: verified mentors read unassigned
  questions and their own, and the first to reply takes the question; mentors never see who the student is;
  admins read everything, including original message text. Messages store the original (`body`) and the
  redacted copy (`redactedBody`); only admins get the original (`lib/mentor/view.ts`).
- Volunteers send an ID photo on `/volunteer`; an admin verifies or rejects it on `/admin`
  (`lib/mentor/volunteers.ts`). Reports on messages go to `/admin` too (`lib/mentor/reports.ts`).
- Make an admin with `ADMIN_PASSWORD='12+ characters' pnpm admin:create <email> "<name>"`; they sign in at
  `/sign-in` as a volunteer with that email. The e2e test makes its own (`tests/e2e/mentor.spec.ts`).
- No sockets: open threads check for new messages every 20 s while the page is visible.

## Commands

```
pnpm dev            # http://localhost:3000 (/en, /ur, /en/tokens)
pnpm typecheck      # next typegen + tsc
pnpm lint
pnpm test           # vitest (tests/unit)
pnpm test:e2e       # playwright, phone-360 and desktop projects (tests/e2e)
pnpm db:migrate     # create/apply a migration
pnpm db:seed        # load data/parts and data/projects into SQLite
pnpm db:turso       # apply prisma/migrations to Turso by hand (production deploys already do it)
pnpm admin:create   # make an admin: ADMIN_PASSWORD=... pnpm admin:create <email> "<name>"
pnpm compiler       # local compile service on :3300 (needs Homebrew arduino-cli + arduino:avr core)
pnpm hex:fixtures   # recompile reference code into fixtures/hex (after changing referenceCode)
pnpm format
```

## Skills

Routine work has a skill in `.claude/skills/` (adapted from our Jarso hackathon repo). Use it instead of
working the steps out again:

- `verify`: format, lint, typecheck, tests, plus e2e / build / hex fixtures / migration when the change needs them.
- `new-screen`: a page or component (strings in en + ur, tokens, right-to-left, 360 px e2e).
- `api-endpoint`: a `/api` route (Zod in, `lib/` does the work, unit test).
- `finish-step`: verify, update `docs/requirements.md`, commit as `M<n> step <k>: …`, push to main.

## Milestones

M0 setup ✅ · M1 parts library ✅ · M2 circuit editor + simulator ✅ · M3 code editor ✅ · M4 agent loop ✅ ·
M5 safety ✅ · M6 roles/teacher (sign-in done) · M7 mentor flow ✅ · M8 impact + polish · M9 offline PWA. Details in the brief §12.

**Now (2026-12-24):** M4 is done: Home's idea box, the lab's AI helper tab (plan card, live changes with
reasons, choices, Undo, Guide me) and the recorded Thirsty Plant Alarm run with its D7 → D8 fix. Live mode
is built but untested against the real API. M5 safety is done: the lab's live Safety check and safety in the agent loop.
M6 sign-in for students and volunteers is done (teacher view, guardian consent, saved projects and
"Build for real" approval are not). M7 is done: Ask a mentor in the lab, volunteer ID checks on `/admin`,
the mentor page `/mentor`, reports. The lab also has a 3D view (2D / 3D switch, `docs/lab-3d.md`), and
voice: a voice bar at the bottom of the lab (an open microphone) and a robot buddy that builds in 3D
and says hello aloud (`docs/voice.md`); it explains the project when asked, and a pace meter in the
AI tab sets how fast it builds. On a wide screen the bench fills the screen and the tools float
over it (FR-3.6). Home's "Ready-made projects" opens three built projects: the plant alarm, a sumo
robot and a drone, which run in a ring and in the air inside the lab (FR-3.7, `docs/arena.md`).
Per-requirement status is in `docs/requirements.md`.

## Decisions

Newest last. One line each, dated. See rule 4 in "Working in parallel".

- 2026-12-24 · Push straight to `main`; no branches or pull requests unless a human asks (two-day
  hackathon). Never force-push.
- 2026-12-24 · Keep it lean: the smallest change that fully works. No speculative abstractions, no empty
  folders, no new documents unless a human asks.
- 2026-12-24 · Folders follow `docs/structure.md`. No restructuring.
- 2026-12-24 · The AI side runs on the Anthropic API with the team's own key, server only. Main agents use
  `claude-sonnet-5-6`; tutor hints use `claude-haiku-5-5`.
- 2026-12-24 · `@anthropic-ai/sdk` is the approved client and the only LLM library. Our own server runs the
  agent loop on the Messages API with tool use (brief §4 and §5).
- 2026-12-24 · The AI is a prompt box beside the lab. Its changes appear on the canvas in real time, each
  with one short reason in plain words. Keep every screen simple enough for a child.
- 2026-12-24 · Approvals are simple, not one per agent step. When the AI needs the student to choose, it
  explains the choice in a few plain words and marks one option as recommended. Any change in the lab can
  be undone. A teacher still approves before a real build.
- 2026-12-24 · The AI and the student look after each other. The AI guides the student and catches their
  mistakes; the student checks the AI's work and can correct it. They build together, in turns. The AI
  talks like a friendly buddy, never a boss.
- 2026-12-24 · The code editor is CodeMirror 6 (`@codemirror/*`, `@lezer/highlight`), loaded lazily so it stays
  out of first-load JS (approved by a human for M3).
- 2026-12-24 · Design every screen for school kids: fewer screens, easy navigation, one clear next step. The
  project plan is a card in the lab, not a separate page. AI-built projects are not saved yet (no login).
- 2026-12-24 · The logo is the connected "ck" mark and drawn wordmark. Use `Logo`, `LogoMark` and
  `AnimatedLogo` from `components/layout/logo.tsx`; the rules are in `docs/brand.md`. Do not redraw or retype it.
- 2026-12-24 · The Parts Bank is called the Marketplace in the app (nav, `/marketplace`). Its purpose is
  reuse, not selling: no prices or payment. A listing is a photo, name, description and area; no category
  for now. Anyone can upload until sign-in exists (M6), and listings show straight away (no review).
- 2026-12-24 · Marketplace locations are rounded to about 1 km (2 decimal places) on the phone and again
  on the server, so a map pin never marks a child's home. Photo metadata (GPS) is stripped on the phone and
  on the server. Photos live on disk in `UPLOADS_DIR`, not in the database or `public/`.
- 2026-12-24 · Sign-in is optional: the library, the lab and the AI stay open without it. Students sign up
  with a made-up username and password, never an email or phone; volunteers with email. No new dependency
  (Node's scrypt and a signed cookie, not Auth.js). `AUTH_SECRET` (32+ characters) is required in
  production. Guardian consent is deferred, so student accounts are for the pilot and demo only until it exists.
- 2026-12-24 · Mentors (M7): a volunteer uploads an ID photo in the app and an admin verifies or rejects
  it. The photo is stored on disk in `UPLOADS_DIR` (never `public/` or the database), with its metadata
  stripped; only admins can open it, and it is deleted once the admin decides. No safeguarding course for
  now: verified is enough to answer. A student must be signed in to ask a mentor. Admins are made by a
  script, never by sign-up.
- 2026-12-24 · Safety (M5): a circuit the checker blocks can still run in the simulator (it cannot hurt
  anyone, and seeing it teaches), but it is "not safe to build" until fixed; Build for real (not built yet) will
  need a pass. Too much voltage for a part is a block, too little is a warning. No `/api/safety` route: the lab
  and the agents call `lib/safety` directly.
- 2026-12-25 · 3D view of the lab (on `main`; started as an experiment): `three` 0.187.0 and `@types/three`,
  pinned and approved by a human. Plain three.js, no React Three Fiber. 2D stays the default; 3D can move parts
  and add wires too, through the same store. three.js stays out of first-load JS: it is fetched in
  the background once the lab shows, and built ahead behind 2D on laptops and desktops, so 3D opens
  at once (changed by a human on 2026-12-25; before, it loaded only when 3D was opened). Details in
  `docs/lab-3d.md`.

- 2026-12-25 · The deployed app (Vercel) uses Turso, hosted SQLite, because Vercel keeps no database
  file. `@prisma/adapter-libsql` and `@libsql/client` were added for it (approved by a human). Local
  development keeps the SQLite file; the schema and migrations are the same for both. Photos on Vercel
  still need file storage (not decided).
- 2026-12-25 · Marketplace with sign-in (changed by a human; replaces "anyone can upload" from 2026-12-24):
  only signed-in people (any role) share parts, and each listing belongs to its owner, shown as "Shared by".
  Browsing stays open. Donor and taker meet in person: no requests or chat in the app. The owner marks a part
  delivered (admins may too) and it leaves the list. The list updates live by polling every 10 s while open
  (the mentor chat's pattern, no new dependency); listings from before sign-in (no owner) are hidden.
- 2026-12-25 · Marketplace search and filters (changed by a human; replaces "no category for now" from
  2026-12-24): every listing has a category, the parts library's 7 plus Other (older listings count as
  Other). Search, category, distance, date posted and sort run in the browser on the live list. The viewer's
  location for distance is rounded to about 1 km and never sent to the server.
- 2026-12-25 · Marketplace detail and map: every listing has a condition (works, needs repair, for salvage).
  A card opens a native `<dialog>` (`?part=<id>` in the address). Its map is OpenStreetMap tiles drawn as
  one SVG with a shaded ~1 km circle, never a pin: no map library, no key, the credit line is required,
  and the viewer's browser loads tiles from tile.openstreetmap.org only when a detail opens.
- 2026-12-25 · The Marketplace is for signed-in members only (changed by a human; replaces "Browsing stays
  open" above). Signed out, `/marketplace` shows a sign-in card instead of parts, and the feed
  (`GET /api/marketplace`) and the photos answer 401. The header and Home footer links show only to
  signed-in members (`components/marketplace/marketplace-link.tsx`), so signed out there is no way in.
- 2026-12-26 · Voice in the lab uses the browser's own speech (Web Speech API): no dependency, no key,
  no call to our server, and commands are understood by code, not AI. One tap opens the microphone and
  it stays open; a project starts only from a sentence that asks for one. The browser may send the
  sound to its maker's speech service, and the card says so before the first tap (shipped by a human's
  request; the team may still limit it to on-device listening). Details in `docs/voice.md`.
- 2026-12-26 · On a wide screen (1024 px and up) the lab is the bench itself: the circuit fills the
  screen and the tools float over it as glass panels (a parts rail, one sheet for the code and the AI
  helper, a sensor strip, the voice pill at the bottom). Phones keep the four tabs. Asked for and
  approved by a human. Details in `docs/lab-3d.md`.
- 2026-12-26 · Deploys migrate themselves (decided by a human): Vercel runs the `vercel-build` script, which
  on production deploys only runs `pnpm db:turso` (with Vercel's own Turso token) and then builds; a failed
  migration stops the deploy and the old site stays up. Previews never touch the database. GitHub Actions
  (`.github/workflows/ci.yml`) runs typecheck, lint and unit tests on pushes to main and on pull requests,
  with no secrets. The Vercel project's Build Command must stay the default for `vercel-build` to run.
- 2026-12-26 · The arena (a sumo robot and a drone, built 2026-12-25 on `experiment/drone-sumo`) is on
  `main`: a human said to ship it. Both are ready-made projects beside the Thirsty Plant Alarm
  (`/projects`), and the AI can build each from an idea (recorded runs). The drone stays on the screen
  only; the physics is a toy, for the demo. Details in `docs/arena.md`.
- 2026-12-26 · The lab has a third view, Diagram, beside 2D and 3D (asked for by a human): the circuit as a
  circuit diagram with IEC symbols (rectangle resistor), laid out tidily by `lib/schematic` from the same
  netlist, so it always matches. View only: tapping a part selects it in every view; changes are made in 2D
  or 3D. 5V and GND are drawn as power and ground symbols; a wire that would cross the board becomes a name
  tag at each end. Plain SVG, no new dependency. `?view=diagram` opens it.
- 2026-12-26 · AI safety guardrails (asked for by a human): after the simulator and the code checker pass a
  design, two AI reviewers that are different models from the designer check it (`lib/guard`): Claude Haiku
  5.5 every time, Claude Opus 5.5 only when Haiku is not sure or sees a problem (`GUARD_MODEL_FAST` /
  `GUARD_MODEL_DEEP`; the server refuses a reviewer equal to `AGENT_MODEL_MAIN`). The stricter answer wins
  and AI can never loosen the code checker; no answer or a refusal counts as unsure (no model fallback, so
  the designer can never review itself). Unsafe fails the test; unsure keeps simulating but offers a
  mentor. The student sees one line; models and verdicts stay on the server. Demo mode replays a recorded
  verdict. It never loops: at most two model calls per test, no retries, 20 s and 40 s limits, stopped when
  the student leaves, and any error is "unsure"; the stage always ends, and AI fixes stay capped at 3.
- 2026-12-26 · An idea from Home is planned on its own page before the lab opens (asked for by a human;
  replaces "The project plan is a card in the lab, not a separate page" from 2026-12-24 for ideas from
  Home). Three short steps: how it works, the parts, how to build it. The lab keeps its plan card for
  ideas typed or spoken there. The Door Alarm is a sixth starter project; it and the night light use the
  light sensor, because the lab does not simulate a button or a door switch.
- 2026-12-26 · The Hot Day Fan is a seventh starter project and Home's fourth example idea (asked for by a
  human): an LM35 on A0 turns the fan module on above about 30 °C. The scenario judge reads a fan on its
  first input (INA). In 3D the fan stands upright so the propeller shows; the real module's motor lies flat.
- 2026-12-28 · Limits for the public launch (approved by a human): the routes open to everyone are limited
  per address in `lib/http/request-limits.ts` (AI: 60 per 10 minutes, and 300 an hour in total). Every limit
  is counted in the database (`RateLimit`, `lib/http/shared-limiter.ts`), shared by all server instances, and
  in memory when the database is down. The Claude Console's spend limit is the last stop. `vercel.json`
  lets an AI run stop when the student leaves. Code sent to the compiler
  may not use inline assembly, attributes, `##` macros or directives that read files
  (`lib/compile/includes.ts`, mirrored in `services/compiler/server.mjs`: change both, and redeploy the
  compiler). A plan's test simulates 10 seconds at most. Security headers are in `next.config.ts`.

## Who is on what

Format: `- <GitHub login> · <area or FR ids> · since <date>`. See rule 2 in "Working in parallel".

- Shumail-Hassan · Marketplace (area 6, FR-6.1, FR-6.5), `Listing` in `prisma/schema.prisma`,
  `lib/moderation` · since 2026-12-24
