---
name: verify
description: Run Cirkit's checks (format, lint, typecheck, unit tests, and e2e, build, hex fixtures or migration when the change needs them) and report the results honestly. Use before saying any task is done and before committing.
---

# Verify

These commands run Node. If your standing rules need consent for that, ask once, naming the whole list.

Run in order. Stop and fix on the first failure.

```bash
pnpm format        # prettier --write
pnpm lint
pnpm typecheck     # next typegen + tsc
pnpm test          # vitest, tests/unit
```

Then only what the change touched:

| Changed                                                       | Also run                                                    |
| ------------------------------------------------------------- | ----------------------------------------------------------- |
| A page, a component, or `messages/*.json`                     | `pnpm test:e2e` (phone-360 and desktop)                     |
| `referenceCode` in `data/projects/*.json`                     | `pnpm hex:fixtures` (needs arduino-cli), then `pnpm test`   |
| `prisma/schema.prisma`                                        | `pnpm db:migrate`, then `pnpm db:seed`                      |
| `data/parts` or `data/projects`                               | `pnpm db:seed`                                              |
| `next.config.ts`, `proxy.ts`, route folders, a new dependency | `pnpm build`; check first-load JS stays near 200 KB gzipped |

## Report

- List each command and pass or fail. Quote failure output as it was printed.
- Never claim a step passed if it was skipped. Say it was skipped and why.
- A check you could not run (no arduino-cli, no consent) is "not run", not "fine".
