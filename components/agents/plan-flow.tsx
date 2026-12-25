"use client";

import {
  ArrowLeft,
  ArrowRight,
  BellRing,
  Cpu,
  FlaskConical,
  LoaderCircle,
  ScanEye,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useId, useState } from "react";
import { SignatureCard } from "@/components/ui/signature-card";
import { buttonClasses } from "@/components/ui/button";
import { Link, useRouter } from "@/i18n/navigation";
import { useAgentRun } from "@/lib/agents/run-store";

export type PlanFlowPart = { slug: string; name: string; image: string };

/** Errors a second try can fix. The others need a new idea. */
const RETRYABLE = new Set(["offline", "busy", "badReply"]);
const STEPS = 3;

/**
 * The plan, one small step at a time, before the lab opens: how it works (is this what you
 * meant?), the parts and their jobs, then how to build it. The run lives in the same store the
 * lab uses, so the lab carries on from this plan without asking the AI again.
 */
export function PlanFlow({ parts }: { parts: PlanFlowPart[] }) {
  const t = useTranslations("ideaPlan");
  const tAi = useTranslations("workspace.ai");
  const locale = useLocale() === "ur" ? "ur" : "en";
  const router = useRouter();
  const run = useAgentRun();
  const [step, setStep] = useState(0);
  const [change, setChange] = useState("");
  const changeId = useId();

  // The idea arrives as ?idea=…. Coming back from a part's page finds the plan still here.
  useEffect(() => {
    const idea = new URLSearchParams(window.location.search).get("idea")?.trim().slice(0, 300);
    if (!idea || idea.length < 3) return router.replace("/");
    const s = useAgentRun.getState();
    const waiting = s.plan !== null && s.choice?.id === "approvePlan";
    if (s.idea !== idea || !(waiting || s.running === "plan")) s.start(idea, locale);
  }, [locale, router]);

  const plan = run.choice?.id === "approvePlan" ? run.plan : null;
  const says = run.items.flatMap((i) => (i.kind === "say" ? [i] : []));
  const info = new Map(parts.map((p) => [p.slug, p]));
  const openLab = (how: "build" | "guide") =>
    router.push(
      `/workspace/new?idea=${encodeURIComponent(run.idea ?? "")}&how=${how}` +
        (run.change ? `&change=${encodeURIComponent(run.change)}` : ""),
    );

  return (
    <div className="flex flex-col gap-6" data-testid="plan-flow">
      <div>
        <p className="eyebrow">{t("eyebrow")}</p>
        <h1 className="mt-2 text-[32px] sm:text-[44px]" dir="auto">
          {plan?.title ?? tAi("stage.plan")}
        </h1>
        {run.idea && (
          <p className="mt-3 text-muted">
            {t("yourIdea")}: <span dir="auto">{run.idea}</span>
          </p>
        )}
        {run.change && (
          <p className="mt-1 text-muted" data-testid="plan-change">
            {t("change.yours")}: <span dir="auto">{run.change}</span>
          </p>
        )}
      </div>

      {/* What the planner said, in its own words. */}
      <ul aria-live="polite" className="flex flex-col gap-2">
        {says.map((s) => (
          <li key={s.id} className="rounded-card bg-paper px-4 py-3 text-ink" dir="auto">
            {s.text}
          </li>
        ))}
        {run.running && (
          <li className="flex items-center gap-2 text-muted">
            <LoaderCircle
              className="size-4 animate-spin motion-reduce:animate-none"
              aria-hidden="true"
            />
            {tAi("stage.plan")}
          </li>
        )}
      </ul>

      {run.error && (
        <div role="alert" className="rounded-card bg-warn-bg px-4 py-3 text-warn-fg">
          <p>{tAi(`error.${run.error.reason}`)}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {RETRYABLE.has(run.error.reason) && (
              <button type="button" onClick={run.retry} className={buttonClasses("secondary")}>
                {tAi("retry")}
              </button>
            )}
            <Link href="/#start" className={buttonClasses("primary")}>
              {t("again")}
            </Link>
          </div>
        </div>
      )}

      {plan && (
        <SignatureCard aria-labelledby="plan-step" data-testid={`plan-step-${step}`}>
          <p className="text-sm text-muted">{t("step", { n: step + 1, total: STEPS })}</p>

          {step === 0 && (
            <>
              <h2 id="plan-step" className="mt-1 text-2xl">
                {t("works.title")}
              </h2>
              <ol className="mt-5 flex flex-col gap-4">
                {(
                  [
                    ["sense", plan.sense, ScanEye],
                    ["decide", plan.decide, Cpu],
                    ["alert", plan.alert, BellRing],
                  ] as const
                ).map(([key, text, Icon]) => (
                  <li key={key} className="flex gap-3">
                    <span className="grid size-11 shrink-0 place-items-center rounded-full bg-lime text-ink">
                      <Icon className="size-5" aria-hidden="true" />
                    </span>
                    <span className="min-w-0">
                      <span className="block font-semibold text-ink">{tAi(`plan.${key}`)}</span>
                      <span className="block text-muted" dir="auto">
                        {text}
                      </span>
                    </span>
                  </li>
                ))}
              </ol>
              <p className="mt-6 font-semibold text-ink">{t("works.question")}</p>
              <div className="mt-3 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className={buttonClasses("accent")}
                >
                  {t("works.yes")}
                  <Forward />
                </button>
                <Link href="/#start" className={buttonClasses("secondary")}>
                  {t("works.no")}
                </Link>
              </div>
            </>
          )}

          {step === 1 && (
            <>
              <h2 id="plan-step" className="mt-1 text-2xl">
                {t("parts.title")}
              </h2>
              <p className="mt-1 text-muted">{t("parts.hint")}</p>
              <ul className="mt-5 grid gap-3 sm:grid-cols-2">
                {plan.parts.map((p) => (
                  <li key={p.part} className="flex">
                    <Link
                      href={`/library/${p.part}`}
                      className="flex w-full items-center gap-3 rounded-input border border-line p-3 hover:border-ink"
                    >
                      <span className="grid size-14 shrink-0 place-items-center rounded-input bg-paper p-1">
                        {info.get(p.part) && (
                          // eslint-disable-next-line @next/next/no-img-element -- static SVG, works offline
                          <img
                            src={info.get(p.part)!.image}
                            alt=""
                            className="size-12 object-contain"
                          />
                        )}
                      </span>
                      <span className="min-w-0">
                        <span className="block font-semibold text-ink">
                          {info.get(p.part)?.name ?? p.part}
                          {p.qty > 1 && (
                            <span className="ms-1 font-normal text-muted">
                              {tAi("plan.qty", { qty: p.qty })}
                            </span>
                          )}
                        </span>
                        <span className="block text-sm text-muted" dir="auto">
                          {p.job}
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
              <h3 className="mt-6 font-semibold text-ink">{t("parts.tests")}</h3>
              <p className="text-sm text-muted">{t("parts.testsWhy")}</p>
              <ul className="mt-2 flex flex-col gap-1">
                {plan.tests.map((test) => (
                  <li key={test.label} className="flex items-start gap-2 text-ink">
                    <FlaskConical className="mt-1 size-4 shrink-0" aria-hidden="true" />
                    <span dir="auto">{test.label}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-6 flex flex-wrap gap-3">
                <Back onClick={() => setStep(0)} label={t("back")} />
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className={buttonClasses("accent")}
                >
                  {t("next")}
                  <Forward />
                </button>
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <h2 id="plan-step" className="mt-1 text-2xl">
                {t("how.title")}
              </h2>
              <div className="mt-5 grid gap-3 sm:grid-cols-2">
                {(["build", "guide"] as const).map((how) => (
                  <button
                    key={how}
                    type="button"
                    onClick={() => openLab(how)}
                    data-testid={`plan-how-${how}`}
                    className={`flex min-h-11 flex-col items-start gap-2 rounded-card border-2 p-4 text-start ${
                      how === "build" ? "border-ink bg-lime" : "border-line hover:border-ink"
                    }`}
                  >
                    <span className="flex flex-wrap items-center gap-2 text-lg font-semibold text-ink">
                      {tAi(`choice.approvePlan.${how}`)}
                      {how === "build" && (
                        <span className="rounded-full bg-ink/10 px-2 py-0.5 text-xs font-medium">
                          {tAi("recommended")}
                        </span>
                      )}
                    </span>
                    <span className={how === "build" ? "text-ink" : "text-muted"}>
                      {t(`how.${how}Why`)}
                    </span>
                  </button>
                ))}
              </div>
              <div className="mt-6">
                <Back onClick={() => setStep(1)} label={t("back")} />
              </div>
            </>
          )}
        </SignatureCard>
      )}

      {/* Not happy with the plan? Say what to change, and the planner makes a new one. */}
      {plan && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (change.trim().length < 3) return;
            run.revise(change);
            setChange("");
            setStep(0);
          }}
          className="flex flex-col gap-2"
        >
          <label htmlFor={changeId} className="font-semibold text-ink">
            {t("change.label")}
          </label>
          <p className="text-sm text-muted">{t("change.hint")}</p>
          <div className="flex flex-wrap gap-2">
            <input
              id={changeId}
              value={change}
              onChange={(e) => setChange(e.target.value.slice(0, 300))}
              placeholder={t("change.placeholder")}
              maxLength={300}
              dir="auto"
              className="min-h-11 min-w-0 flex-1 basis-60 rounded-input border border-border-input bg-surface px-3 text-base text-ink placeholder:text-muted"
            />
            <button
              type="submit"
              disabled={change.trim().length < 3}
              className={buttonClasses("primary")}
            >
              {t("change.submit")}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

function Forward() {
  return <ArrowRight className="size-4 rtl:-scale-x-100" aria-hidden="true" strokeWidth={2.5} />;
}

function Back({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button type="button" onClick={onClick} className={buttonClasses("secondary")}>
      <ArrowLeft className="size-4 rtl:-scale-x-100" aria-hidden="true" strokeWidth={2.5} />
      {label}
    </button>
  );
}
