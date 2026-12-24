import { getTranslations } from "next-intl/server";
import { SiteHeader } from "@/components/layout/site-header";
import { ButtonArrow, buttonClasses } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";

// Temporary landing page until Sign in (M6) and student Home exist.
export default async function LandingPage() {
  const t = await getTranslations("landing");

  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-20">
        <p className="eyebrow">{t("eyebrow")}</p>
        <h1 className="mt-3 max-w-3xl text-[40px] sm:text-[56px]">{t("title")}</h1>
        <p className="mt-5 max-w-xl text-lg text-muted">{t("mission")}</p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link href="/library" className={buttonClasses("primary")}>
            {t("openLibrary")}
            <ButtonArrow />
          </Link>
          <Link href="/workspace/thirsty-plant-alarm" className={buttonClasses("accent")}>
            {t("openWorkspace")}
          </Link>
          <Link href="/workspace/blank" className={buttonClasses("secondary")}>
            {t("startBlank")}
          </Link>
          <Link href="/tokens" className={buttonClasses("secondary")}>
            {t("seeTokens")}
          </Link>
        </div>
      </main>
    </>
  );
}
