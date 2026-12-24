---
name: api-endpoint
description: Add a Next.js Route Handler under app/api that validates its input with Zod and hands the work to a module in lib/. Use when adding any /api route (simulate, safety, agents, projects, mentor, moderation).
---

# API endpoint

`app/api/compile/route.ts` with `lib/compile/` is the reference. Copy its shape.

## Layout

```
lib/<area>/schema.ts      Zod schemas for the request and the response, plus inferred types
lib/<area>/<verb>.ts      the work; starts with `import "server-only"` if it reads env, the DB or a key
app/api/<area>/route.ts   thin: read body → Zod → call lib → Response.json
tests/unit/<area>.test.ts tests the lib function and the schemas (no HTTP server needed)
```

## Rules

- The route does no business logic. It parses, calls one function in `lib/`, and maps the result to a status.
- Parse every body, query and param with Zod (`safeParse`), and answer 400 with a plain message when it fails.
- Cap the body size before parsing JSON (see `readLimited` in the compile route). Move that helper to
  `lib/http/` the second time it is needed, not before.
- Responses are a discriminated union on `ok` (`{ ok: true, … }` / `{ ok: false, reason, … }`), sent with
  `cache-control: no-store`.
- Replies from another service or from the LLM are external input: validate them with Zod too. Invalid
  LLM output means retry, then fail with a friendly message.
- Outbound calls get a timeout (`AbortSignal.timeout`). Take `fetch` as a parameter so tests can fake it.
- `ANTHROPIC_API_KEY` and every other secret are read on the server only. Nothing from a student's
  profile goes into a prompt: circuit, code, project text and age band only.
- Safety decisions come from `lib/safety` (fixed rules). The LLM may explain a result, never decide it.
- Streaming (agent progress) uses Server-Sent Events from the route; keep the event shapes in the schema file.
- Before using a Next.js API you are not sure of, read `node_modules/next/dist/docs/`.

Then run the `verify` skill, and add the route to the README if a person needs to call it by hand.
