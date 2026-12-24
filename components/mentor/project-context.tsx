"use client";

import { useTranslations } from "next-intl";
import type { ThreadContext } from "@/lib/mentor/schema";
import { TONE, type Tone } from "./tone";

/**
 * The project a question carries, for mentors: idea, plan, parts, wires, code, what the AI said, the
 * last test and the safety check. Never anything about the student.
 */
export function ProjectContext({
  context,
  partNames,
  tone,
}: {
  context: ThreadContext;
  /** Part slug to its name in the page's language. */
  partNames: Record<string, string>;
  tone: Tone;
}) {
  const t = useTranslations("mentorThread.context");
  const ts = useTranslations("workspace.safety");
  const c = TONE[tone];
  const { netlist, plan, safety } = context;
  const nameOf = (id: string) => {
    if (id === "uno") return "Arduino Uno";
    const part = netlist.components.find((p) => p.id === id)?.part;
    return part ? `${partNames[part] ?? part} (${id})` : id;
  };
  const box = `rounded-input p-3 ${c.theirs}`;
  const heading = "text-sm font-semibold";

  return (
    <section className="flex flex-col gap-3" aria-label={t("title")} data-testid="project-context">
      <h3 className="text-base font-semibold">{t("title")}</h3>

      {context.idea && (
        <div className={box}>
          <p className={heading}>{t("idea")}</p>
          <p className="mt-1 text-sm" dir="auto">
            {context.idea}
          </p>
        </div>
      )}

      {plan && (
        <div className={box}>
          <p className={heading}>{t("plan")}</p>
          <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
            {(["sense", "decide", "alert"] as const).map((k) => (
              <div key={k} className="contents">
                <dt className={c.muted}>{t(k)}</dt>
                <dd dir="auto">{plan[k]}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}

      <div className={box}>
        <p className={heading}>{t("parts")}</p>
        {netlist.components.length === 0 ? (
          <p className={`mt-1 text-sm ${c.muted}`}>{t("noParts")}</p>
        ) : (
          <ul className="mt-1 flex flex-wrap gap-1.5">
            {netlist.components.map((p) => (
              <li key={p.id} className={`rounded-full px-2.5 py-0.5 text-xs ${c.chip}`}>
                <bdi>{nameOf(p.id)}</bdi>
              </li>
            ))}
          </ul>
        )}
        {netlist.wires.length > 0 && (
          <details className="mt-2">
            <summary className="min-h-11 cursor-pointer content-center text-sm font-semibold">
              {t("wires", { count: netlist.wires.length })}
            </summary>
            <ul className="flex flex-col gap-1 font-mono text-xs" dir="ltr">
              {netlist.wires.map((w, i) => (
                <li key={i}>
                  {nameOf(w.from.c)} {w.from.pin} → {nameOf(w.to.c)} {w.to.pin}
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>

      {context.code.trim() && (
        <details className={box}>
          <summary className={`min-h-11 cursor-pointer content-center ${heading}`}>
            {t("code")}
          </summary>
          <pre
            className="mt-1 max-h-80 overflow-auto font-mono text-xs leading-relaxed whitespace-pre"
            dir="ltr"
          >
            {context.code}
          </pre>
        </details>
      )}

      {context.aiLines.length > 0 && (
        <div className={box}>
          <p className={heading}>{t("aiLines")}</p>
          <ul className="mt-1 flex flex-col gap-1 text-sm">
            {context.aiLines.map((line, i) => (
              <li key={i} dir="auto">
                {line}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className={box}>
        <p className={heading}>{t("tests")}</p>
        <p className="mt-1 text-sm" data-tests={String(context.testsPassed)}>
          {context.testsPassed === null
            ? t("testsNone")
            : context.testsPassed
              ? t("testsPassed")
              : t("testsFailed")}
        </p>
      </div>

      {safety && (
        <div className={box} data-safety={safety.status}>
          <p className={heading}>{t("safety")}</p>
          <p className="mt-1 text-sm">
            {safety.status === "pass"
              ? ts("statusPass")
              : safety.status === "warn"
                ? ts("statusWarn")
                : ts("statusBlock")}
          </p>
          {safety.issues.length > 0 && (
            <ul className="mt-2 flex flex-col gap-1.5 text-sm">
              {safety.issues.map((issue, i) => (
                <li key={i} className="flex gap-2">
                  <span
                    className={`h-fit shrink-0 rounded-full px-2 text-xs font-semibold ${
                      issue.level === "block" ? "bg-warn-bg text-warn-fg" : c.chip
                    }`}
                  >
                    {issue.level === "block" ? ts("levelBlock") : ts("levelWarn")}
                  </span>
                  <span>
                    {ts(`rule.${issue.rule}`, {
                      ...issue.values,
                      part: issue.componentIds.map(nameOf).join(", "),
                    })}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
