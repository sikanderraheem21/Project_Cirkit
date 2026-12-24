"use client";

import { useTranslations } from "next-intl";
import type { ThreadSummary } from "@/lib/mentor/view";

/** A question in a list: its first words and where it stands. */
export function ThreadLink({ thread, onOpen }: { thread: ThreadSummary; onOpen: () => void }) {
  const t = useTranslations("mentorThread");
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex min-h-11 w-full flex-col items-start gap-1 rounded-input bg-ws-panel-2 px-3 py-2 text-start hover:bg-ws-line"
    >
      <span className="line-clamp-2 text-sm" dir="auto">
        {thread.question}
      </span>
      <span
        className={`rounded-full px-2 text-xs font-semibold ${
          thread.status === "ANSWERED" ? "bg-lime text-ink" : "bg-ws-line text-ws-muted"
        }`}
      >
        {t(`status.${thread.status}`)}
      </span>
    </button>
  );
}
