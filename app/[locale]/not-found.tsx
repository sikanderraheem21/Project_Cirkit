import { getTranslations } from "next-intl/server";
import { SiteHeader } from "@/components/layout/site-header";
import { ButtonArrow, buttonClasses } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";

/** Shown for an unknown address, and when a page calls notFound() (no such part, project or machine). */
export default async function NotFoundPage() {
  const t = await getTranslations("problemPage");
  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto flex max-w-6xl flex-col items-start px-4 py-16 sm:px-6">
        <h1 className="text-[36px] sm:text-[48px]">{t("notFoundTitle")}</h1>
        <p className="mt-3 max-w-2xl text-muted">{t("notFoundBody")}</p>
        <Link href="/" className={buttonClasses("primary", "mt-8")}>
          {t("home")}
          <ButtonArrow />
        </Link>
      </main>
    </>
  );
}
