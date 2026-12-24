"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";
import { useWorkspace } from "@/lib/workspace/store";

export function SerialMonitor() {
  const t = useTranslations("workspace.serial");
  const serial = useWorkspace((s) => s.serial);
  const clear = useWorkspace((s) => s.clearSerial);
  const box = useRef<HTMLPreElement>(null);

  // Keep the newest line in view.
  useEffect(() => {
    const el = box.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [serial]);

  return (
    <section
      aria-labelledby="ws-serial-title"
      className="rounded-input border border-ws-line bg-ws-panel p-3"
    >
      <div className="flex items-center justify-between">
        <h2 id="ws-serial-title" className="eyebrow !text-ws-muted">
          {t("title")}
        </h2>
        <button
          type="button"
          onClick={clear}
          disabled={!serial}
          className="min-h-11 rounded-input px-3 text-sm text-ws-muted hover:text-ws-text disabled:opacity-40"
        >
          {t("clear")}
        </button>
      </div>
      <pre
        ref={box}
        data-testid="serial-output"
        dir="ltr"
        tabIndex={0}
        aria-live="off"
        className="mt-1 h-28 overflow-auto rounded-input bg-ws-bg p-2 font-mono text-[13px] leading-snug text-ws-text"
      >
        {serial || <span className="font-sans text-ws-muted">{t("empty")}</span>}
      </pre>
    </section>
  );
}
