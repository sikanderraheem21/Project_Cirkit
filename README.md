# Cirkit

> Education is a right, not a privilege. So is learning to build.

Cirkit is a free, not-for-profit platform that helps young people turn their own ideas into working
electronics projects: **Plan → Learn the parts → Wire → Code → Simulate → Build for real**. AI agents plan
the project, draft the wiring and code, test the design in an in-browser simulator, find and fix bugs, and
check safety. The student approves every step, and verified volunteer mentors answer anything the AI is
unsure about.

Works in English and Urdu, on low-end phones, and (later) fully offline.

## Run it

Requirements: Node 24+, pnpm.

```bash
pnpm install
cp .env.example .env
pnpm db:migrate        # creates prisma/dev.db
pnpm db:seed           # loads the parts library and starter projects
pnpm dev               # http://localhost:3000
```

Useful pages: `/en`, `/ur`, `/en/tokens` (design tokens), `/en/library` (parts library).

### Tests

```bash
pnpm test                        # unit tests
pnpm exec playwright install chromium   # first time only
pnpm test:e2e                    # end-to-end, at 360 px phone width and desktop
```

### Docker

```bash
docker compose up --build        # http://localhost:3000
```

The compose file runs a one-off `migrate` service, the app (SQLite database in a volume) and the
arduino-cli compiler service, which sits on an internal network with no route to the internet. The
compiler image has not been built or tested yet; in development use `pnpm compiler` (needs Homebrew
arduino-cli and the `arduino:avr` core).

## Docs

- [docs/scope.md](docs/scope.md): the scope we submitted for the hackathon.
- [docs/requirements.md](docs/requirements.md): every requirement with its milestone and status. Update it
  in the same commit that changes a requirement.
- [docs/brief.md](docs/brief.md): the build brief (stack, screens, data model, milestones).
- [docs/structure.md](docs/structure.md): where things live, where new work goes, and what to read first
  if you are new.
- [docs/brand.md](docs/brand.md): the logo, when to use each version, and how the artwork is made.

## Project layout

```
app/[locale]/       pages (en, ur); root layout sets lang + dir
app/api/compile/    compiles a sketch (precompiled copy first, then the compiler service)
app/api/tutor/      "Explain this code" (recorded answer for starter code, else the Claude API)
app/api/agents/     the AI agent loop: runs one stage and streams its events (Server-Sent Events)
app/api/auth/       sign-up, sign-in and sign-out for students and volunteers
app/api/mentor/     questions to volunteer mentors, replies, the volunteer ID photo
app/api/moderation/ reports, and the admin's volunteer checks
app/api/health/     200 when the app and its database answer, 503 when not (for an uptime monitor)
components/         ui/ (buttons, chips, cards), layout/ (header, logo, language switch), library/,
                    workspace/, editor/ (CodeMirror), agents/ (idea box, the lab's AI tab), auth/ (sign-in),
                    mentor/ (questions and the mentor page), admin/
i18n/               next-intl routing and request config
messages/           en.json, ur.json
lib/                db client, parts/, projects/, netlist/, sim/, compile/, agents/ (tutor and agent loop), auth/, mentor/, marketplace/, moderation/, safety/ (the deterministic safety checker)
data/               parts, starter projects and starter sketches (JSON, source of truth)
fixtures/hex/       precompiled reference programs (`pnpm hex:fixtures`)
fixtures/demo/      recorded AI for demo mode (DEMO_MODE=true): tutor answers and the agent run
services/compiler/  arduino-cli compile service (plain Node)
scripts/            part image and hex fixture builders, create-admin.ts
prisma/             schema, migrations, seed
tests/              unit/ (vitest), e2e/ (playwright)
docs/               scope.md, requirements.md, brief.md, structure.md, brand.md
.claude/skills/     routines for repeat work (verify, new-screen, api-endpoint, finish-step)
```

The full map, with where each milestone's new folders go, is in [docs/structure.md](docs/structure.md).

## Licence

Cirkit is open source under the [MIT licence](LICENSE).

### Licences of third-party code

| Package                                                          | Licence     | Notes                                                                     |
| ---------------------------------------------------------------- | ----------- | ------------------------------------------------------------------------- |
| avr8js                                                           | MIT         | Simulator (Milestone 2)                                                   |
| @wokwi/elements                                                  | MIT         | 12 part drawings in `public/parts/` (pre-rendered), simulator parts in M2 |
| Fonts (Space Grotesk, Inter, JetBrains Mono, Noto Nastaliq Urdu) | SIL OFL 1.1 | Self-hosted via `next/font`                                               |
