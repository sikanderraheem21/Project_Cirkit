"use client";

import { useTranslations } from "next-intl";
import type { ThreadSummary } from "@/lib/mentor/view";
import type { Tone } from "./tone";

const STYLE = {
  lab: {
    item: "bg-ws-panel-2 hover:bg-ws-line",
    selected: "bg-ws-line",
    answered: "bg-lime text-ink",
    waiting: "bg-ws-line text-ws-muted",
    reason: "text-ws-muted",
  },
  page: {
    item: "border border-line bg-surface hover:border-ink",
    selected: "border border-ink bg-lime-tint",
    answered: "bg-lime text-ink",
    waiting: "bg-paper text-muted",
    reason: "text-muted",
  },
} as const;

/** A question in a list: its first words, where it stands and (for mentors) why it came in. */
export function ThreadLink({
  thread,
  onOpen,
  tone = "lab",
  selected = false,
  showReason = false,
}: {
  thread: ThreadSummary;
  onOpen: () => void;
  tone?: Tone;
  selected?: boolean;
  showReason?: boolean;
}) {
  const t = useTranslations("mentorThread");
  const s = STYLE[tone];
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-current={selected || undefined}
      data-testid="thread-link"
      className={`flex min-h-11 w-full flex-col items-start gap-1 rounded-input px-3 py-2 text-start ${
        selected ? s.selected : s.item
      }`}
    >
      <span className="line-clamp-2 text-sm" dir="auto">
        {thread.question}
      </span>
      <span className="flex flex-wrap items-center gap-2">
        <span
          className={`rounded-full px-2 text-xs font-semibold ${
            thread.status === "ANSWERED" ? s.answered : s.waiting
          }`}
        >
          {t(`status.${thread.status}`)}
        </span>
        {showReason && (
          <span className={`text-xs ${s.reason}`} data-reason={thread.reason}>
            {t(`reason.${thread.reason}`)}
          </span>
        )}
      </span>
    </button>
  );
}
