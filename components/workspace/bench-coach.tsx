"use client";

import { Lightbulb, TriangleAlert, Zap } from "lucide-react";
import { useTranslations } from "next-intl";
import { WORKING_NOTES, type BenchNoteKey } from "@/lib/bench/solve";

/** Something gave way or is about to: said as a warning. */
const TROUBLE: ReadonlySet<BenchNoteKey> = new Set(["short", "fuseBlown", "bulbBlown"]);

/**
 * The first-circuit bench's one line: what the circuit is doing right now and why, in plain
 * words. The text is worked out by code from the circuit (lib/bench), not by AI. The buddy says
 * the same line (components/voice/voice-control.tsx).
 */
export function BenchCoach({
  note,
  line,
}: {
  note: BenchNoteKey;
  /** While the buddy is assembling the bench: its line, in place of the note. */
  line?: string;
}) {
  const t = useTranslations("bench");
  const trouble = line === undefined && TROUBLE.has(note);
  const Icon = trouble ? TriangleAlert : WORKING_NOTES.has(note) ? Zap : Lightbulb;
  return (
    <p
      role="status"
      data-testid="bench-coach"
      data-note={note}
      data-building={line !== undefined}
      className={`flex items-start gap-3 rounded-card border px-4 py-3 text-sm leading-snug lg:pointer-events-auto lg:max-w-2xl lg:rounded-3xl lg:hud-glass ${
        trouble ? "border-led-on text-ws-text" : "border-ws-line text-ws-text"
      }`}
    >
      <Icon
        className={`mt-0.5 size-5 shrink-0 ${
          trouble ? "text-led-on" : WORKING_NOTES.has(note) ? "text-lime" : "text-ws-muted"
        }`}
        aria-hidden="true"
      />
      <span>{line ?? t(`note.${note}`)}</span>
    </p>
  );
}
