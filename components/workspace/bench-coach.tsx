"use client";

import { Lightbulb, TriangleAlert, Zap } from "lucide-react";
import { useTranslations } from "next-intl";
import type { BenchNoteKey } from "@/lib/bench/solve";

/** Something gave way or is about to: said as a warning. */
const TROUBLE: ReadonlySet<BenchNoteKey> = new Set(["short", "fuseBlown", "bulbBlown"]);
/** Something is working. */
const WORKING: ReadonlySet<BenchNoteKey> = new Set([
  "bulbBright",
  "bulbDim",
  "bulbsShare",
  "motorOn",
  "magnetOn",
]);

/**
 * The first-circuit bench's one line: what the circuit is doing right now and why, in plain
 * words. The text is worked out by code from the circuit (lib/bench), not by AI. The buddy says
 * the same line (components/voice/voice-control.tsx).
 */
export function BenchCoach({ note }: { note: BenchNoteKey }) {
  const t = useTranslations("bench");
  const trouble = TROUBLE.has(note);
  const Icon = trouble ? TriangleAlert : WORKING.has(note) ? Zap : Lightbulb;
  return (
    <p
      role="status"
      data-testid="bench-coach"
      data-note={note}
      className={`flex items-start gap-3 rounded-card border px-4 py-3 text-sm leading-snug lg:pointer-events-auto lg:max-w-2xl lg:rounded-3xl lg:hud-glass ${
        trouble ? "border-led-on text-ws-text" : "border-ws-line text-ws-text"
      }`}
    >
      <Icon
        className={`mt-0.5 size-5 shrink-0 ${
          trouble ? "text-led-on" : WORKING.has(note) ? "text-lime" : "text-ws-muted"
        }`}
        aria-hidden="true"
      />
      <span>{t(`note.${note}`)}</span>
    </p>
  );
}
