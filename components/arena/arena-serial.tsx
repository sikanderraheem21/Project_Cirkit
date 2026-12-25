"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";
import { useArena } from "@/lib/arena/store";

/** What the student's own program printed with Serial. */
export function ArenaSerial() {
  const t = useTranslations("arena.serial");
  const serial = useArena((s) => s.serial);
  const box = useRef<HTMLPreElement>(null);

  // Keep the newest line in view.
  useEffect(() => {
    const el = box.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [serial]);

  return (
    <section
      aria-labelledby="arena-serial-title"
      className="rounded-input border border-ws-line bg-ws-panel p-3"
    >
      <h2 id="arena-serial-title" className="eyebrow !text-ws-muted">
        {t("title")}
      </h2>
      <pre
        ref={box}
        data-testid="arena-serial"
        dir="ltr"
        tabIndex={0}
        className="mt-2 h-24 overflow-auto rounded-input bg-ws-bg p-2 font-mono text-[13px] leading-snug text-ws-text"
      >
        {serial || <span className="font-sans text-ws-muted">{t("empty")}</span>}
      </pre>
    </section>
  );
}
