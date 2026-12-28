"use client";

import { useTranslations } from "next-intl";
import { Logo } from "@/components/layout/logo";
import { Button, buttonClasses } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";

/**
 * Shown when a page breaks while it is drawn. Next logs server errors itself, so this only helps the
 * student: try the page again, or start over. (Next docs, error.js, read 2026-12-28: `retry`.)
 */
export default function ErrorPage({ retry }: { error: unknown; retry: () => void }) {
  const t = useTranslations("problemPage");
  return (
    <main id="main" className="mx-auto flex max-w-6xl flex-col items-start px-4 py-16 sm:px-6">
      <Logo />
      <div role="alert">
        <h1 className="mt-10 text-[36px] sm:text-[48px]">{t("errorTitle")}</h1>
        <p className="mt-3 max-w-2xl text-muted">{t("errorBody")}</p>
      </div>
      <div className="mt-8 flex flex-wrap gap-3">
        <Button onClick={() => retry()}>{t("retry")}</Button>
        <Link href="/" className={buttonClasses("secondary")}>
          {t("home")}
        </Link>
      </div>
    </main>
  );
}
