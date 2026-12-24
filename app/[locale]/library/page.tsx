import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { PartLibrary } from "@/components/library/part-library";
import { SiteHeader } from "@/components/layout/site-header";
import { pick } from "@/lib/i18n/localized";
import { PARTS } from "@/lib/parts";
import type { PartCardData } from "@/lib/parts/search";
import { DEMO_CURRENT_PROJECT, getStarterProject } from "@/lib/projects";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("library");
  return { title: t("title") };
}

export default async function LibraryPage() {
  const [t, locale] = await Promise.all([getTranslations("library"), getLocale()]);

  // Only what the grid needs goes to the browser.
  const cards: PartCardData[] = PARTS.map((p) => ({
    slug: p.slug,
    category: p.category,
    name: pick(p.name, locale),
    job: pick(p.job, locale),
    searchText: `${p.name.en} ${p.job.en}`,
    image: p.image,
    level: p.level,
    flagged: p.flagged,
    salvageable: p.salvageable,
  }));
  const inProject = getStarterProject(DEMO_CURRENT_PROJECT)?.partSlugs ?? [];

  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto max-w-6xl px-4 pt-8 pb-16 sm:px-6 sm:pt-12">
        <p className="eyebrow">{t("eyebrow")}</p>
        <h1 className="mt-2 text-[36px] sm:text-[48px]">{t("title")}</h1>
        <p className="mt-3 mb-6 max-w-2xl text-muted">{t("intro")}</p>
        <PartLibrary parts={cards} inProject={inProject} />
      </main>
    </>
  );
}
