"use client";

import { ArrowRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef } from "react";
import { Link } from "@/i18n/navigation";
import { HEADING } from "./display";
import { HelpDemo } from "./help-demo";
import { TwoBeat } from "./two-beat";
import { useInView } from "./use-in-view";

/** Asking for help: the AI helper first, a verified mentor behind it, with volunteering one link away. */
export function HelpSection() {
  const t = useTranslations("landing.help");
  const stage = useRef<HTMLDivElement>(null);
  const play = useInView(stage, { threshold: 0.5 });

  return (
    <section
      aria-labelledby="help-title"
      className="mx-auto grid w-full max-w-6xl gap-10 px-4 py-24 sm:px-6 lg:grid-cols-[5fr_6fr] lg:items-center lg:gap-16 lg:ps-[11.5rem]"
    >
      <div className="grid content-start gap-4">
        <h2 id="help-title" className={HEADING}>
          <TwoBeat first={t("first")} second={t("second")} />
        </h2>
        <p className="text-lg text-muted">{t("note")}</p>
        <Link
          href="/sign-in"
          className="inline-flex min-h-11 w-fit items-center gap-2 font-semibold text-copper underline underline-offset-4 hover:decoration-2"
        >
          {t("link")}
          <ArrowRight aria-hidden="true" className="size-5 rtl:-scale-x-100" />
        </Link>
      </div>
      <div ref={stage} className="rounded-card bg-line-soft p-4 sm:p-8">
        <HelpDemo play={play} />
      </div>
    </section>
  );
}
