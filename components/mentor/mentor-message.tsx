"use client";

import { useTranslations } from "next-intl";
import { EyeOff } from "lucide-react";
import type { MessageView } from "@/lib/mentor/view";
import { ReportButton } from "./report-button";
import { TONE, type Tone } from "./tone";

/** One message: who wrote it, the text (contact details hidden), and a Report button. */
export function MentorMessage({
  message: m,
  tone,
  original,
}: {
  message: MessageView;
  tone: Tone;
  original: boolean;
}) {
  const t = useTranslations("mentorThread");
  const c = TONE[tone];
  const who = m.mine
    ? t("you")
    : m.from === "mentor"
      ? t("mentorName", { name: m.author ?? "" })
      : (m.author ?? t("student"));
  return (
    <li
      className={`rounded-input px-3 py-2 ${m.mine ? c.mine : c.theirs}`}
      data-from={m.from}
      data-testid="mentor-message"
    >
      <p className={`text-xs font-semibold ${c.muted}`}>
        <bdi>{who}</bdi>
      </p>
      <p className="mt-0.5 text-sm whitespace-pre-wrap" dir="auto">
        {m.text}
      </p>
      {m.hidden && (
        <p className={`mt-1 flex items-center gap-1.5 text-xs ${c.muted}`}>
          <EyeOff className="size-3.5 shrink-0" aria-hidden="true" />
          {t("hiddenNote")}
        </p>
      )}
      {!m.mine && !original && <ReportButton messageId={m.id} tone={tone} />}
    </li>
  );
}
