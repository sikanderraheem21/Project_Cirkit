---
name: new-screen
description: Add or change a Cirkit page or UI component the way the existing ones are built (locale route, strings in English and Urdu, design tokens, right-to-left, 44 px touch targets, a 360 px e2e test). Use for any work under app/[locale] or components/.
---

# New screen or component

Copy the pattern from `app/[locale]/library/page.tsx` (plain page) or `app/[locale]/library/[slug]/page.tsx`
(page that reads the URL). The screen's content is in `docs/brief.md` §7; its look is in §6. Folder names
for each screen are in `docs/structure.md`.

## Steps

1. **Strings first.** Add one namespace per screen to `messages/en.json` and the same keys to
   `messages/ur.json`. A unit test fails if the keys differ. Wrap Latin runs inside Urdu text ("20 mA")
   in U+2066 … U+2069.
2. **Page** at `app/[locale]/<route>/page.tsx`: a Server Component with `generateMetadata`, `<SiteHeader />`
   and `<main id="main" className="mx-auto max-w-6xl px-4 …">`. Text comes from
   `getTranslations("<namespace>")`.
3. **Reading `params`?** Never `await params` at the top of the page. Render the shared frame, and read
   params in a child inside `<Suspense>` with a skeleton fallback.
4. **Components** go in `components/<area>/`, one small typed component per file. Server Component by
   default. Add `"use client"` only on the leaf that needs state or browser APIs.
5. **Reuse before building:** `Button` / `buttonClasses`, `Chip`, `SignatureCard`, `LocalText` in
   `components/ui/`; Radix for tabs, sliders and toggles (pass `dir`); icons from `lucide-react`.
6. **e2e** in `tests/e2e/<screen>.spec.ts`: the main action works, the Urdu page renders, and there is no
   sideways scroll at 360 px (see `horizontalOverflow` in `library.spec.ts`).
7. Run the `verify` skill.

## Rules

- Colours, fonts, radius and shadows come from the tokens in `app/globals.css` (`bg-paper`, `text-ink`,
  `bg-ws-panel`, `rounded-card`, `shadow-signature`). No raw hex in class names. `lime` is a fill, never
  text on white.
- Right-to-left: logical utilities only (`ms-`, `pe-`, `start-`, `text-start`). Mirror arrows with
  `rtl:-scale-x-100`. Code, pin names and numbers get `dir="ltr"`.
- Links and navigation come from `@/i18n/navigation`, not `next/link` or `next/navigation`.
- Client components must not import Zod. Import types with `import type` from `*schema.ts` files, and
  values only from the Zod-free modules listed in `CLAUDE.md`.
- Every control is a real `<button>`, `<a>` or `<label>`, at least 44 px tall (`min-h-11`), reachable by
  keyboard, with an `aria-label` when it is an icon only.
- One `SignatureCard` per screen, for the most important card.
- Copy is for a secondary-school student: short sentences, no jargon, friendly, and it says why.
- No emoji as icons, no gradients, no tracking scripts.
- The workspace is the dark screen: use the `ws-*` tokens there, and lazy-load the simulator and editor.
