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
- Commit in small steps with clear messages.
- Student-facing copy: short sentences, no jargon, friendly, always explain _why_.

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
- Package manager: **pnpm**. Build scripts allowed are listed in `pnpm-workspace.yaml`.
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
  breadboard, jumper wires, soil and water sensors and relay module are hand-drawn in the same style.
  Do not use the Wokwi web components on library pages: they add JavaScript.
- **Keep Zod out of client components.** Client code imports only Zod-free modules:
  `lib/parts/categories.ts`, `lib/parts/search.ts`, `lib/parts/try-it.ts`, `lib/i18n/localized.ts`,
  and `import type` from schema files. Importing a value from a `*schema.ts` file adds ~30 KB gzipped.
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

## Commands

```
pnpm dev            # http://localhost:3000 (/en, /ur, /en/tokens)
pnpm typecheck      # next typegen + tsc
pnpm lint
pnpm test           # vitest (tests/unit)
pnpm test:e2e       # playwright, phone-360 and desktop projects (tests/e2e)
pnpm db:migrate     # create/apply a migration
pnpm db:seed        # load data/parts and data/projects into SQLite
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

M0 setup ✅ · M1 parts library ✅ · M2 circuit editor + simulator ✅ · M3 code editor · M4 agent loop ·
M5 safety · M6 roles/teacher · M7 mentor flow · M8 impact + polish · M9 offline PWA. Details in the brief §12.

**Now (2026-12-24):** M2 steps 1 to 3 are done (netlist logic, simulator core, compile service). Still to
do in M2: the simulator Web Worker and the workspace screen (canvas, input sliders, serial monitor).
Per-requirement status is in `docs/requirements.md`.
