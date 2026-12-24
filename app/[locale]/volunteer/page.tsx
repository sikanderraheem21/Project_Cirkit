import { CircleCheck, Clock } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { SiteHeader } from "@/components/layout/site-header";
import { ButtonArrow, buttonClasses } from "@/components/ui/button";
import { SignatureCard } from "@/components/ui/signature-card";
import { Link } from "@/i18n/navigation";
import { currentSession } from "@/lib/auth/current";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth.volunteer");
  return { title: t("metaTitle") };
}

const STEPS = ["account", "verify", "course", "review"] as const;

/** Where a volunteer lands after joining (M6). Verification itself is M7. */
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

async function VolunteerSteps() {
  const [t, session] = await Promise.all([getTranslations("auth.volunteer"), currentSession()]);

  if (session?.role !== "MENTOR") {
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

  return (
    <>
      <h1 className="text-[32px] sm:text-[44px]">{t("title", { name: session.name })}</h1>
      <p className="mt-3 mb-8 text-[17px] text-muted">{t("intro")}</p>
      <SignatureCard aria-labelledby="volunteer-steps">
        <h2 id="volunteer-steps" className="text-2xl">
          {t("stepsTitle")}
        </h2>
        <ol className="mt-4 flex flex-col gap-3">
          {STEPS.map((step, index) => {
            const done = index === 0;
            return (
              <li
                key={step}
                className="flex items-center gap-3 rounded-input border border-line px-4 py-3"
              >
                {done ? (
                  <CircleCheck aria-hidden="true" className="size-6 shrink-0 text-success-fg" />
                ) : (
                  <Clock aria-hidden="true" className="size-6 shrink-0 text-muted" />
                )}
                <span className="flex-1 font-medium">{t(`steps.${step}`)}</span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                    done ? "bg-success-bg text-success-fg" : "bg-paper text-muted"
                  }`}
                >
                  {t(done ? "done" : "soon")}
                </span>
              </li>
            );
          })}
        </ol>
      </SignatureCard>
    </>
  );
}
