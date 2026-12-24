import { Plus } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { SiteHeader } from "@/components/layout/site-header";
import { buttonClasses } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("marketplace");
  return { title: t("title") };
}

// The list of parts and the map come next; for now this page leads to the upload form.
export default async function MarketplacePage() {
  const t = await getTranslations("marketplace");

  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto max-w-6xl px-4 pt-8 pb-16 sm:px-6 sm:pt-12">
        <p className="eyebrow">{t("eyebrow")}</p>
        <h1 className="mt-2 text-[36px] sm:text-[48px]">{t("title")}</h1>
        <p className="mt-3 max-w-2xl text-muted">{t("intro")}</p>
        <Link href="/marketplace/new" className={buttonClasses("accent", "mt-6")}>
          <Plus aria-hidden="true" className="size-4" />
          {t("addPart")}
        </Link>
      </main>
    </>
  );
}
