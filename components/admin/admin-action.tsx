"use client";

import { useTranslations } from "next-intl";
import { useState, type ReactNode } from "react";
import { useRouter } from "@/i18n/navigation";
import { postMentor } from "@/lib/mentor/client";

/** Buttons that POST one admin decision, then say it is done (and refresh the page's lists). */
export function AdminAction({
  url,
  choices,
  doneText,
}: {
  url: string;
  choices: { label: string; body: unknown; primary?: boolean; icon?: ReactNode }[];
  doneText: string;
}) {
  const t = useTranslations("admin");
  const router = useRouter();
  const [state, setState] = useState<"idle" | "busy" | "done" | "failed">("idle");

  if (state === "done") return <p className="text-sm font-semibold text-success-fg">{doneText}</p>;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        {choices.map((c) => (
          <button
            key={c.label}
            type="button"
            disabled={state === "busy"}
            onClick={async () => {
              setState("busy");
              const problem = await postMentor(url, c.body);
              setState(problem ? "failed" : "done");
              if (!problem) router.refresh();
            }}
            className={`inline-flex min-h-11 items-center gap-2 rounded-button px-4 text-sm font-semibold disabled:opacity-50 ${
              c.primary ? "bg-ink text-white hover:bg-ink/90" : "border border-ink hover:bg-ink/5"
            }`}
          >
            {c.icon}
            {c.label}
          </button>
        ))}
      </div>
      {state === "failed" && (
        <p role="alert" className="text-sm text-warn-fg">
          {t("failed")}
        </p>
      )}
    </div>
  );
}
