import { CircleCheck, Clock } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { SiteHeader } from "@/components/layout/site-header";
import { ButtonArrow, buttonClasses } from "@/components/ui/button";
import { SignatureCard } from "@/components/ui/signature-card";
import { Link } from "@/i18n/navigation";
import { IdPhotoForm } from "@/components/auth/id-photo-form";
import { currentSession } from "@/lib/auth/current";
import { actorFor } from "@/lib/mentor/threads";
import { volunteerStatus } from "@/lib/mentor/volunteers";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth.volunteer");
  return { title: t("metaTitle") };
}

const STEPS = ["account", "verify", "answer"] as const;

/** Where a volunteer lands after joining: their steps, and the ID photo an admin checks (M7). */
export default function VolunteerPage() {
  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto max-w-2xl px-4 pt-8 pb-16 sm:px-6 sm:pt-12">
        <Suspense fallback={<div className="min-h-96" />}>
          <VolunteerSteps />
        </Suspense>
      </main>
    </>
  );
}

type StepState = "done" | "pending" | "soon";

async function VolunteerSteps() {
  const [t, session] = await Promise.all([getTranslations("auth.volunteer"), currentSession()]);
  const actor = session?.role === "MENTOR" ? await actorFor(session) : null;
  const status = actor ? await volunteerStatus(actor) : null;

  if (!actor || !status) {
    return (
      <SignatureCard>
        <p className="text-[17px]">{t(session ? "notVolunteer" : "signInPrompt")}</p>
        <Link href={session ? "/" : "/sign-in"} className={buttonClasses("primary", "mt-5")}>
          {t(session ? "home" : "signInLink")}
          <ButtonArrow />
        </Link>
      </SignatureCard>
    );
  }

  const verified = status.verification === "VERIFIED";
  const checking = !verified && status.idSubmitted && status.verification === "PENDING";
  const state: Record<(typeof STEPS)[number], StepState> = {
    account: "done",
    verify: verified ? "done" : checking ? "pending" : "soon",
    answer: verified ? "done" : "soon",
  };
  const label: Record<StepState, string> = {
    done: t("done"),
    pending: t("pending"),
    soon: t("soon"),
  };

  return (
    <>
      <h1 className="text-[32px] sm:text-[44px]">{t("title", { name: actor.name })}</h1>
      <p className="mt-3 mb-8 text-[17px] text-muted">{t("intro")}</p>
      <SignatureCard aria-labelledby="volunteer-steps">
        <h2 id="volunteer-steps" className="text-2xl">
          {t("stepsTitle")}
        </h2>
        <ol className="mt-4 flex flex-col gap-3">
          {STEPS.map((step) => (
            <li
              key={step}
              className="flex items-center gap-3 rounded-input border border-line px-4 py-3"
              data-step={step}
              data-state={state[step]}
            >
              {state[step] === "done" ? (
                <CircleCheck aria-hidden="true" className="size-6 shrink-0 text-success-fg" />
              ) : (
                <Clock aria-hidden="true" className="size-6 shrink-0 text-muted" />
              )}
              <span className="flex-1 font-medium">{t(`steps.${step}`)}</span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  state[step] === "done"
                    ? "bg-success-bg text-success-fg"
                    : state[step] === "pending"
                      ? "bg-info-bg text-info-fg"
                      : "bg-paper text-muted"
                }`}
              >
                {label[state[step]]}
              </span>
            </li>
          ))}
        </ol>

        <div className="mt-6 border-t border-line pt-5">
          {verified ? (
            <>
              <p className="text-[17px]">{t("verified")}</p>
              <Link href="/mentor" className={buttonClasses("primary", "mt-4")}>
                {t("openQueue")}
                <ButtonArrow />
              </Link>
            </>
          ) : checking ? (
            <p className="text-[17px]">{t("idChecking")}</p>
          ) : (
            <>
              <h3 className="text-xl">{t("idTitle")}</h3>
              <p className="mt-2 text-muted">{t("idWhy")}</p>
              <p className="mt-2 mb-4 text-sm text-muted">{t("idPrivacy")}</p>
              {status.verification === "REJECTED" && (
                <p className="mb-4 rounded-input bg-warn-bg px-3 py-2 text-sm text-warn-fg">
                  {t("idRejected")}
                </p>
              )}
              <IdPhotoForm />
            </>
          )}
        </div>
      </SignatureCard>
    </>
  );
}
