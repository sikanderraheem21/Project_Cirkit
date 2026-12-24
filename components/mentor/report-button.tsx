"use client";

import { useTranslations } from "next-intl";
import { Flag } from "lucide-react";
import { useState } from "react";
import { postMentor, type MentorProblem } from "@/lib/mentor/client";
import { MENTOR_LIMITS } from "@/lib/mentor/limits";
import { TONE, type Tone } from "./tone";

/** Report a message to the safety moderators (FR-8.6). */
export function ReportButton({ messageId, tone }: { messageId: string; tone: Tone }) {
  const t = useTranslations("mentorThread");
  const c = TONE[tone];
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [done, setDone] = useState(false);
  const [problem, setProblem] = useState<MentorProblem | null>(null);

  if (done) return <p className={`mt-1 text-xs ${c.muted}`}>{t("reportDone")}</p>;
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`mt-1 inline-flex min-h-9 items-center gap-1.5 text-xs ${c.muted} hover:underline`}
      >
        <Flag className="size-3.5" aria-hidden="true" />
        {t("report")}
      </button>
    );
  }
  return (
    <form
      className="mt-2 flex flex-col gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        if (reason.trim().length < MENTOR_LIMITS.reportMin) return setProblem("invalid");
        const next = await postMentor("/api/moderation/report", { messageId, reason });
        setProblem(next);
        if (!next) setDone(true);
      }}
    >
      <label htmlFor={`report-${messageId}`} className="text-xs font-semibold">
        {t("reportLabel")}
      </label>
      <input
        id={`report-${messageId}`}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        maxLength={MENTOR_LIMITS.reportMax}
        dir="auto"
        className={`min-h-11 rounded-input border px-3 text-sm ${c.input}`}
      />
      <div className="flex gap-2">
        <button
          type="submit"
          className="min-h-11 rounded-button bg-lime px-3 text-xs font-semibold text-ink"
        >
          {t("reportSend")}
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className={`min-h-11 px-3 text-xs ${c.muted}`}
        >
          {t("cancel")}
        </button>
      </div>
      {problem && <p className="text-xs text-warn-fg">{t(`error.${problem}`)}</p>}
    </form>
  );
}
