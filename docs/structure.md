# Where things live

One map for people and for AI sessions. If you add a folder, add it here in the same commit.

## New here? Read in this order

1. [README.md](../README.md): what Cirkit is and how to run it.
2. [scope.md](scope.md): what we promised to build.
3. [requirements.md](requirements.md): what is done, partly done and not started.
4. [brief.md](brief.md): only the sections for the milestone you are picking up (§12 lists them).
5. [CLAUDE.md](../CLAUDE.md): the working agreement and the stack notes. Claude Code loads it by itself.

## What exists today

| Folder                          | What goes in it                                                                                |
| ------------------------------- | ---------------------------------------------------------------------------------------------- |
| `app/[locale]/`                 | Pages, one folder per screen. A page only loads data and composes components.                  |
| `app/api/`                      | Route handlers, one folder per endpoint. Thin: parse, call `lib/`, reply.                      |
| `app/robots.ts`, `sitemap.ts`   | What search engines may read, and the list of public pages in both languages.                  |
| `app/global-error.tsx`          | Shown only when the layout itself breaks. Other errors: `error.tsx` in `app/[locale]/`.        |
| `components/ui/`                | Shared building blocks: button, chip, signature card, localized text.                          |
| `components/layout/`            | Header, logo, language switch.                                                                 |
| `components/<screen>/`          | Components used by one screen (`library/`, `workspace/`, `marketplace/` today).                |
| `components/agents/`            | The AI helper: idea box (Home and lab), the plan page's steps, the lab's AI tab, test results. |
| `components/auth/`              | Sign-in form, the header's account area and sign-out button.                                   |
| `components/mentor/`            | Mentor threads (lab and `/mentor`), Ask a mentor card, the project view, report and AI check.  |
| `components/projects/`          | My projects: the signed-in person's saved projects on `/projects`, with Rename and Remove.     |
| `components/admin/`             | The admin page's action buttons.                                                               |
| `components/arena/`             | The arena: the 3D view, scoreboard, flight controls, AI helper, code.                          |
| `components/voice/`             | The lab's voice bar: talk to the AI helper and it talks back ([voice.md](voice.md)).           |
| `components/editor/`            | The CodeMirror code editor (loaded lazily) and its Arduino highlighting and suggestions.       |
| `components/landing/`           | Home: the scroll story (hero, page thread, How it works demos, closing card) and its hooks.    |
| `lib/<area>/`                   | Logic with no React. `schema.ts` holds the Zod schemas; the other files hold the work.         |
| `lib/db.ts`                     | The Prisma client. Server only.                                                                |
| `lib/site.ts`                   | The public address of the site, for robots and the sitemap.                                    |
| `i18n/`                         | next-intl setup: locales, routing, navigation helpers.                                         |
| `lib/i18n/`                     | Helpers for content that carries its own English and Urdu text (parts, projects).              |
| `messages/`                     | Interface strings: `en.json` and `ur.json`, same keys in both.                                 |
| `data/parts/`, `data/projects/` | The verified parts and starter projects. JSON is the source of truth.                          |
| `data/sketches/`                | Starter sketches that are not a project (`blank.json` for a blank project).                    |
| `data/builds/`                  | The sumo robot and the drone ready-wired, for `/projects` ([arena.md](arena.md)).              |
| `fixtures/hex/`                 | Precompiled reference programs, built by `pnpm hex:fixtures`.                                  |
| `fixtures/demo/`                | Recorded AI replayed in demo mode: `explain/` (tutor), `agent-run/` (agent loop), en + ur.     |
| `public/brand/`                 | Runtime artwork and icons. See [brand guidelines](brand.md).                                   |
| `scripts/brand/`                | Canonical paths, renderer and approved motion reference.                                       |
| `brand-exports/`                | Offline print, raster and motion exports.                                                      |
| `public/parts/`                 | Part drawings (static SVG).                                                                    |
| `public/landing/`               | The two character drawings on Home (Sara and Hina, from the demo film).                        |
| `public/marketplace/`           | The three example pictures the Marketplace shows while nothing is shared (3D drawings).        |
| `prisma/`                       | Database schema, migrations and seed.                                                          |
| `services/compiler/`            | The arduino-cli compile service. Plain Node, runs on its own.                                  |
| `scripts/`                      | One-off build scripts (part images, hex fixtures).                                             |
| `tests/unit/`                   | Vitest, one file per `lib/` area: `<area>.test.ts`.                                            |
| `tests/e2e/`                    | Playwright, one file per screen: `<screen>.spec.ts`.                                           |
| `docs/`                         | Scope, requirements, brief, brand guide and this map.                                          |
| `presentation1/`                | The HackX Round 1 slides: one HTML file, its assets and a PDF copy. Not part of the app.       |
| `.claude/skills/`               | Step-by-step routines for repeat work: `verify`, `new-screen`, `api-endpoint`, `finish-step`.  |
| `.github/workflows/`            | GitHub Actions: `ci.yml` runs typecheck, lint and unit tests on pushes and pull requests.      |

M6 added `sign-in/` and `volunteer/` under `app/[locale]/`, `app/api/auth/` and `components/auth/`.
`plan/` under `app/[locale]/` is where an idea from Home is planned, before the lab opens.
`[...rest]/` catches every address with no page and shows `not-found.tsx` in the visitor's language.
M7 added `mentor/` (verified mentors answer), `admin/` (ID checks and reports) and the ID photo step on
`volunteer/` under `app/[locale]/`, and `app/api/mentor/` and `app/api/moderation/`. `scripts/create-admin.ts`
makes admin accounts (`pnpm admin:create`).

Areas in `lib/` today: `parts`, `projects`, `netlist`, `sim`, `compile`, `canvas`, `canvas3d` (the lab in
3D, three.js, loaded only when opened: see [lab-3d.md](lab-3d.md)), `schematic` (the circuit
diagram's symbols and tidy layout), `guard` (the two AI safety reviewers after the code checker), `workspace`, `i18n`,
`agents` (the tutor in `tutor.ts`; the agent loop: protocol `run-schema.ts`, tools `tools.ts`, Claude
stages `live.ts`, `orchestrator.ts`, and the lab's client store `run-store.ts`; the Claude client in
`claude.ts`, prompts in `prompts/`), `http`
(capped request body reading and request limits for routes), `auth` (sign-in for students and volunteers: scrypt passwords,
a signed session cookie, an attempt limit), `safety` (the deterministic checker: `rules.ts`, `checker.ts`, and
`idea.ts` for unsafe ideas), `mentor` (M7: questions to mentors, who may see what in `access.ts`,
volunteer ID checks, reports), `marketplace` and `moderation` (contact redaction, started early for marketplace listings).

`lib/canvas/layouts.json` is generated by `node scripts/build-part-layouts.mjs` (part sizes and pin positions).

`lib/arena` (see [arena.md](arena.md)) holds the sumo ring and the drone: the two
toy physics worlds, the runner that steps a simulated Uno and a world together, its Web Worker, the
recorded helper's verdicts and the page's store. `wiring.ts` reads a robot's or drone's wiring from
the lab's circuit, and `builds.ts` judges the lab's ring and flight tests; the arena panel the lab
shows is `components/arena/lab-ring.tsx`. Its 3D models are in `lib/canvas3d/arena`, and the
sensors a simulated Uno can talk to (MPU-6050, HC-SR04) are in `lib/sim/devices`. The arena's
programs are `data/sketches/arena-*.json`.

`lib/voice` turns a spoken sentence into a lab command (`commands.ts`, pure and unit-tested) and wraps
the browser's listening and speaking (`speech.ts`, browser only). `store.ts` says whether the helper is
talking or listening right now, for the 3D lab's robot buddy.

`lib/bench` is the first-circuit bench (`/workspace/first-circuit`): a lab with no Uno and no code.
`solve.ts` works out the current in every part and what gives way (pure, unit-tested), `outputs.ts`
turns that into what the canvas draws, `starter.ts` is the finished first circuit, `build.ts` the steps the buddy assembles it in and `parts.ts` lists
its parts. Its diagram layout is `lib/schematic/bench.ts`, its 3D models `lib/canvas3d/models/bench.ts`,
and in `components/workspace/` the line under the bench is `bench-coach.tsx` and the 2D state
drawings (a meter's needle among them) are `bench-overlay.tsx`.

The lab's welcome tour is `components/workspace/lab-tour.tsx` (its steps: `lib/workspace/tour.ts`), and
"Save a picture" is `components/workspace/save-picture.tsx` (the picture itself: `lib/workspace/picture.ts`).

`lib/saved` is saved projects: what may be saved (`schema.ts`), the owner-only reads and writes
(`projects.ts`), limits and the browser's calls. The routes are `app/api/projects/`, a saved project
opens at `workspace/saved/[id]`, and the lab's button is `components/workspace/save-project.tsx`.
`lib/workspace/load-parts.ts` gives both lab pages their localised parts.
`lib/workspace/meters.ts` works out what a voltmeter and an ammeter read beside the Uno.

`lib/landing` holds what Home's animation is computed from: easing helpers (`motion.ts`) and the jumper
wire's geometry (`wire.ts`). No React and no DOM, like `lib/sim`.

## Where new work goes

From Brief §11. Create a folder when its first file is written, not before.

| Milestone          | Pages (`app/[locale]/`) | API (`app/api/`) | Components   | Logic (`lib/`) | Other          |
| ------------------ | ----------------------- | ---------------- | ------------ | -------------- | -------------- |
| M6 roles + teacher | `classroom/[id]/`       | `classroom/`     | `classroom/` |                |                |
| M8 impact + polish | `impact/`               |                  |              |                |                |
| M9 offline         |                         |                  |              |                | service worker |

## Rules that keep it tidy

- `app/` routes and composes. `components/` is React. `lib/` is logic with no React. Keep them apart.
- Import across folders with the `@/` alias. No `../../` chains.
- File names are kebab-case. One component per file.
- Zod lives in `*schema.ts` files. Client components import types from them (`import type`), never values.
- `lib/sim` and `lib/netlist` use no browser and no Node APIs, so they run in a Web Worker and in tests.
- A module that reads env vars, the database or a secret starts with `import "server-only"`.
- Every `lib/` area that the working agreement names (safety, redaction, netlist, agent tools) ships with unit tests.
- Local-only folders are git-ignored and never committed: `.next/`, `node_modules/`, `lib/generated/prisma/`, `prisma/*.db`, `test-results/`, `playwright-report/`, `.env`, `uploads/` (marketplace photos).

## Decisions not made yet

- **Route groups.** The brief groups pages as `(auth)`, `(student)`, `(mentor)`, `(teacher)`. Groups do not change URLs, so they can be added in M6 when each role gets its own layout. Until then pages sit directly under `app/[locale]/`.
- **Editor state (decided in M2).** One Zustand store in `lib/workspace/store.ts`; pure derived logic in `lib/workspace/circuit.ts`. The M2 screen lives at `workspace/[slug]` (starter project slug) with its components in `components/workspace/`; M4 added `workspace/new?idea=…` for a project the AI builds (in memory, not saved). It becomes `[projectId]` when projects are saved (after sign-in, M6).
