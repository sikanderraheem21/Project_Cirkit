@AGENTS.md

# Cirkit

Free, not-for-profit electronics learning platform for secondary-school students in low-income and rural
communities (focus on girls), built for a hackathon. Students go **Plan → Learn the parts → Wire → Code →
Simulate → Build for real**, helped by AI agents that test and fix their own circuit in a simulator, with
volunteer mentors for anything unsure or safety-related.

**The full product brief is [docs/brief.md](docs/brief.md). Read the relevant section before starting a milestone.**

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

## Commands

```
pnpm dev            # http://localhost:3000 (/en, /ur, /en/tokens)
pnpm typecheck      # next typegen + tsc
pnpm lint
pnpm test           # vitest (tests/unit)
pnpm test:e2e       # playwright, phone-360 and desktop projects (tests/e2e)
pnpm db:migrate     # create/apply a migration
pnpm db:seed        # load data/parts and data/projects into SQLite
pnpm format
```

## Milestones

M0 setup ✅ · M1 parts library · M2 circuit editor + simulator · M3 code editor · M4 agent loop ·
M5 safety · M6 roles/teacher · M7 mentor flow · M8 impact + polish · M9 offline PWA. Details in the brief §12.
