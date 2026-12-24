"use client";

import { RefreshCw } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "@/i18n/navigation";
import type { ThreadSummary } from "@/lib/mentor/view";
import { MentorThread } from "./mentor-thread";
import { ThreadLink } from "./thread-link";

/**
 * The mentor's desk: questions the AI handed over, questions they are helping with, and the open
 * thread with the student's project. On phones the list and the thread take turns.
 */
export function MentorDesk({
  open,
  mine,
  partNames,
}: {
  open: ThreadSummary[];
  mine: ThreadSummary[];
  partNames: Record<string, string>;
}) {
  const t = useTranslations("mentor");
  const router = useRouter();
  const [selected, setSelected] = useState<string | null>(null);
  const [refreshing, startRefresh] = useTransition();
  const refresh = () => startRefresh(() => router.refresh());
  const panel = useRef<HTMLDivElement>(null);

  function openThread(id: string) {
    setSelected(id);
    // On phones the thread replaces the list: bring its top into view.
    if (window.matchMedia("(max-width: 1023px)").matches) {
      requestAnimationFrame(() => panel.current?.scrollIntoView({ block: "start" }));
    }
  }

  function close() {
    setSelected(null);
    refresh();
  }

  const list = (id: string, title: string, threads: ThreadSummary[], empty: string) => (
    <section aria-labelledby={id} data-testid={id}>
      <h2 id={id} className="mb-3 text-xl">
        {title}
      </h2>
      {threads.length === 0 ? (
        <p className="text-sm text-muted">{empty}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {threads.map((th) => (
            <li key={th.id}>
              <ThreadLink
                thread={th}
                tone="page"
                showReason
                selected={th.id === selected}
                onOpen={() => openThread(th.id)}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[18rem_minmax(0,1fr)]">
      <div className={`flex flex-col gap-6 ${selected ? "max-lg:hidden" : ""}`}>
        {list("mentor-open", t("open"), open, t("noOpen"))}
        {list("mentor-mine", t("mine"), mine, t("noMine"))}
        <button
          type="button"
          onClick={refresh}
          disabled={refreshing}
          className="inline-flex min-h-11 items-center gap-2 self-start text-sm font-semibold text-muted hover:text-ink disabled:opacity-50"
        >
          <RefreshCw className={`size-4 ${refreshing ? "animate-spin" : ""}`} aria-hidden="true" />
          {t("refresh")}
        </button>
      </div>

      <div
        ref={panel}
        className={`min-w-0 scroll-mt-4 ${selected ? "max-lg:min-h-svh" : "max-lg:hidden"}`}
      >
        {selected ? (
          <div className="rounded-card border border-line bg-surface p-4 sm:p-5">
            <MentorThread
              key={selected}
              id={selected}
              tone="page"
              onBack={close}
              partNames={partNames}
            />
          </div>
        ) : (
          <p className="rounded-card border border-dashed border-line p-6 text-muted">
            {t("pick")}
          </p>
        )}
      </div>
    </div>
  );
}
