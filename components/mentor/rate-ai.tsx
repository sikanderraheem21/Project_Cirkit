"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { postMentor, type MentorProblem } from "@/lib/mentor/client";
import { MENTOR_LIMITS } from "@/lib/mentor/limits";
import type { Verdict } from "@/lib/mentor/view";
import { TONE, type Tone } from "./tone";

/** A mentor checks the AI's answer: correct, or needs a fix (FR-5.5). */
export function RateAi({
  threadId,
  current,
  tone,
}: {
  threadId: string;
  current: Verdict | null;
  tone: Tone;
}) {
  const t = useTranslations("mentorThread");
  const c = TONE[tone];
  const [verdict, setVerdict] = useState<Verdict | null>(current);
  const [note, setNote] = useState("");
  const [saved, setSaved] = useState(false);
  const [problem, setProblem] = useState<MentorProblem | null>(null);

  async function save(next: Verdict) {
    setVerdict(next);
    setSaved(false);
    const result = await postMentor(`/api/mentor/threads/${threadId}/rate`, {
      verdict: next,
      ...(note.trim() ? { note } : {}),
    });
    setProblem(result);
    setSaved(!result);
  }

  return (
    <fieldset
      className={`rounded-input border px-3 py-2 ${tone === "lab" ? "border-ws-line" : "border-line"}`}
    >
      <legend className="px-1 text-sm font-semibold">{t("rateTitle")}</legend>
      <div className="flex flex-wrap gap-2">
        {(["correct", "needsFix"] as const).map((v) => (
          <button
            key={v}
            type="button"
            aria-pressed={verdict === v}
            onClick={() => save(v)}
            className={`min-h-11 rounded-button border px-3 text-sm font-semibold ${
              verdict === v
                ? "border-ink bg-lime text-ink"
                : tone === "lab"
                  ? "border-ws-line"
                  : "border-line"
            }`}
          >
            {t(v === "correct" ? "rateCorrect" : "rateNeedsFix")}
          </button>
        ))}
      </div>
      {verdict === "needsFix" && (
        <div className="mt-2 flex flex-col gap-1">
          <label htmlFor={`rate-${threadId}`} className="text-xs font-semibold">
            {t("rateNote")}
          </label>
          <input
            id={`rate-${threadId}`}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={MENTOR_LIMITS.noteMax}
            dir="auto"
            className={`min-h-11 rounded-input border px-3 text-sm ${c.input}`}
          />
          <button
            type="button"
            onClick={() => save("needsFix")}
            className="min-h-11 self-start rounded-button bg-lime px-3 text-xs font-semibold text-ink"
          >
            {t("rateSave")}
          </button>
        </div>
      )}
      {saved && <p className={`mt-1 text-xs ${c.muted}`}>{t("rateSaved")}</p>}
      {problem && <p className="mt-1 text-xs text-warn-fg">{t(`error.${problem}`)}</p>}
    </fieldset>
  );
}
