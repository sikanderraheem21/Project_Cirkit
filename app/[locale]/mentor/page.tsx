import { CircleCheck, HeartHandshake, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { SiteHeader } from "@/components/layout/site-header";
import { MentorDesk } from "@/components/mentor/mentor-desk";
import { buttonClasses, ButtonArrow } from "@/components/ui/button";
import { SignatureCard } from "@/components/ui/signature-card";
import { Link } from "@/i18n/navigation";
import { currentSession } from "@/lib/auth/current";
import { pick } from "@/lib/i18n/localized";
import { actorFor, mentorQueue } from "@/lib/mentor/threads";
import { PARTS } from "@/lib/parts";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("mentor");
  return { title: t("metaTitle"), robots: { index: false, follow: false } };
}

const RULES = ["here", "personal", "danger", "report"] as const;

/** Verified volunteer mentors answer the questions the AI handed over (M7). */
export default function MentorPage() {
  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto max-w-6xl px-4 pt-8 pb-16 sm:px-6 sm:pt-12">
        <Suspense fallback={<div className="min-h-96" />}>
          <MentorPanels />
        </Suspense>
      </main>
    </>
  );
}

async function MentorPanels() {
  const [t, locale, session] = await Promise.all([
    getTranslations("mentor"),
    getLocale(),
    currentSession(),
  ]);
  const mentor = session?.role === "MENTOR" ? await actorFor(session) : null;

  if (!mentor || !mentor.verified) {
    const pending = Boolean(mentor);
    return (
      <div className="mx-auto max-w-xl">
        <SignatureCard>
          <p className="text-[17px]">{pending ? t("notVerified") : t("signIn")}</p>
          <Link
            href={pending ? "/volunteer" : "/sign-in"}
            className={buttonClasses("primary", "mt-5")}
          >
            {pending ? t("notVerifiedLink") : t("signInLink")}
            <ButtonArrow />
          </Link>
        </SignatureCard>
      </div>
    );
  }

  const queue = await mentorQueue(mentor);
  const partNames = Object.fromEntries(PARTS.map((p) => [p.slug, pick(p.name, locale)]));

  return (
    <>
      <h1 className="text-[32px] sm:text-[44px]">{t("title")}</h1>
      <p className="mt-3 max-w-2xl text-[17px] text-muted">{t("intro")}</p>

      <ul className="mt-5 flex flex-wrap gap-2" data-testid="mentor-stats">
        <li className="inline-flex items-center gap-2 rounded-full bg-surface px-3 py-1.5 text-sm font-semibold">
          <HeartHandshake className="size-4" aria-hidden="true" />
          {t("helped", { count: queue.stats.helped })}
        </li>
        <li className="inline-flex items-center gap-2 rounded-full bg-surface px-3 py-1.5 text-sm font-semibold">
          <CircleCheck className="size-4" aria-hidden="true" />
          {t("solved", { count: queue.stats.solved })}
        </li>
      </ul>

      <aside
        className="mt-6 mb-8 rounded-card bg-info-bg p-4 text-info-fg"
        aria-labelledby="mentor-rules"
      >
        <h2 id="mentor-rules" className="flex items-center gap-2 text-base font-semibold">
          <ShieldCheck className="size-5 shrink-0" aria-hidden="true" />
          {t("rulesTitle")}
        </h2>
        <ul className="mt-2 flex list-disc flex-col gap-1 ps-5 text-sm">
          {RULES.map((r) => (
            <li key={r}>{t(`rules.${r}`)}</li>
          ))}
        </ul>
      </aside>

      <MentorDesk open={queue.open} mine={queue.mine} partNames={partNames} />
    </>
  );
}
