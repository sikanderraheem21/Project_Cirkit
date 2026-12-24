# Where things live

One map for people and for AI sessions. If you add a folder, add it here in the same commit.

## New here? Read in this order

1. [README.md](../README.md): what Cirkit is and how to run it.
2. [scope.md](scope.md): what we promised to build.
3. [requirements.md](requirements.md): what is done, partly done and not started.
4. [brief.md](brief.md): only the sections for the milestone you are picking up (§12 lists them).
5. [CLAUDE.md](../CLAUDE.md): the working agreement and the stack notes. Claude Code loads it by itself.

## What exists today

| Folder                          | What goes in it                                                                               |
| ------------------------------- | --------------------------------------------------------------------------------------------- |
| `app/[locale]/`                 | Pages, one folder per screen. A page only loads data and composes components.                 |
| `app/api/`                      | Route handlers, one folder per endpoint. Thin: parse, call `lib/`, reply.                     |
| `components/ui/`                | Shared building blocks: button, chip, signature card, localized text.                         |
| `components/layout/`            | Header, logo, language switch.                                                                |
| `components/<screen>/`          | Components used by one screen (`library/` today).                                             |
| `lib/<area>/`                   | Logic with no React. `schema.ts` holds the Zod schemas; the other files hold the work.        |
| `lib/db.ts`                     | The Prisma client. Server only.                                                               |
| `i18n/`                         | next-intl setup: locales, routing, navigation helpers.                                        |
| `lib/i18n/`                     | Helpers for content that carries its own English and Urdu text (parts, projects).             |
| `messages/`                     | Interface strings: `en.json` and `ur.json`, same keys in both.                                |
| `data/parts/`, `data/projects/` | The verified parts and starter projects. JSON is the source of truth.                         |
| `fixtures/hex/`                 | Precompiled reference programs, built by `pnpm hex:fixtures`.                                 |
| `public/parts/`                 | Part drawings (static SVG).                                                                   |
| `prisma/`                       | Database schema, migrations and seed.                                                         |
| `services/compiler/`            | The arduino-cli compile service. Plain Node, runs on its own.                                 |
| `scripts/`                      | One-off build scripts (part images, hex fixtures).                                            |
| `tests/unit/`                   | Vitest, one file per `lib/` area: `<area>.test.ts`.                                           |
| `tests/e2e/`                    | Playwright, one file per screen: `<screen>.spec.ts`.                                          |
| `docs/`                         | Scope, requirements, brief and this map.                                                      |
| `.claude/skills/`               | Step-by-step routines for repeat work: `verify`, `new-screen`, `api-endpoint`, `finish-step`. |

Areas in `lib/` today: `parts`, `projects`, `netlist`, `sim`, `compile`, `i18n`.

## Where new work goes

From Brief §11. None of these exist yet; create a folder when its first file is written, not before.

| Milestone                     | Pages (`app/[locale]/`)       | API (`app/api/`)                    | Components               | Logic (`lib/`)                                                     | Other            |
| ----------------------------- | ----------------------------- | ----------------------------------- | ------------------------ | ------------------------------------------------------------------ | ---------------- |
| M2 circuit editor + simulator | `workspace/[projectId]/`      |                                     | `circuit/`, `simulator/` | `sim/worker.ts`                                                    |                  |
| M3 code editor                |                               |                                     | `editor/`                |                                                                    |                  |
| M4 agent loop                 | `home/`, `plan/[projectId]/`  | `agents/`, `simulate/`, `projects/` | `agents/`                | `agents/` (orchestrator, one file per agent, `tools/`, `prompts/`) | `fixtures/demo/` |
| M5 safety                     |                               | `safety/`                           |                          | `safety/` (`rules.ts`, `checker.ts`)                               |                  |
| M6 roles + teacher            | `sign-in/`, `classroom/[id]/` | `auth/`, `classroom/`               | `classroom/`             |                                                                    |                  |
| M7 mentor flow                | `mentor/`, `volunteer/`       | `mentor/`, `moderation/`            | `mentor/`                | `moderation/redact.ts`                                             |                  |
| M8 impact + polish            | `impact/`                     |                                     |                          |                                                                    |                  |
| M9 offline                    |                               |                                     |                          |                                                                    | service worker   |

## Rules that keep it tidy

- `app/` routes and composes. `components/` is React. `lib/` is logic with no React. Keep them apart.
- Import across folders with the `@/` alias. No `../../` chains.
- File names are kebab-case. One component per file.
- Zod lives in `*schema.ts` files. Client components import types from them (`import type`), never values.
- `lib/sim` and `lib/netlist` use no browser and no Node APIs, so they run in a Web Worker and in tests.
- A module that reads env vars, the database or a secret starts with `import "server-only"`.
- Every `lib/` area that the working agreement names (safety, redaction, netlist, agent tools) ships with unit tests.
- Local-only folders are git-ignored and never committed: `.next/`, `node_modules/`, `lib/generated/prisma/`, `prisma/*.db`, `test-results/`, `playwright-report/`, `.env`.

## Decisions not made yet

- **Route groups.** The brief groups pages as `(auth)`, `(student)`, `(mentor)`, `(teacher)`. Groups do not change URLs, so they can be added in M6 when each role gets its own layout. Until then pages sit directly under `app/[locale]/`.
- **Editor state.** The brief names Zustand for the circuit editor and simulator state but not a folder for the store. Decide in the plan for the M2 workspace step.
