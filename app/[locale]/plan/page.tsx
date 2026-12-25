import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { PlanFlow } from "@/components/agents/plan-flow";
import { SiteHeader } from "@/components/layout/site-header";
import { pick } from "@/lib/i18n/localized";
import { PARTS } from "@/lib/parts";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("ideaPlan");
  return { title: t("metaTitle") };
}

/**
 * Between Home's idea box and the lab: the AI's plan, read in three short steps (how it works,
 * the parts, how to build it). The idea is in the address (?idea=…) and is read in the browser,
 * so this page stays prerendered.
 */
export default async function PlanPage() {
  const locale = await getLocale();
  // Only what a part's card shows, so no part data beyond this reaches the browser.
  const parts = PARTS.map((p) => ({ slug: p.slug, name: pick(p.name, locale), image: p.image }));
  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto max-w-3xl px-4 pt-8 pb-16 sm:px-6 sm:pt-12">
        <PlanFlow parts={parts} />
      </main>
    </>
  );
}
