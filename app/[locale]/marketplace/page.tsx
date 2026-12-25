import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { SiteHeader } from "@/components/layout/site-header";
import { ListingGrid } from "@/components/marketplace/listing-grid";
import { ListingGridSkeleton } from "@/components/marketplace/listing-grid-skeleton";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("marketplace");
  return { title: t("title") };
}

// The frame renders instantly; who is signed in and the parts are read per request inside
// <Suspense>. Signed-out visitors see a sign-in card instead of the parts.
export default async function MarketplacePage() {
  const t = await getTranslations("marketplace");

  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto max-w-6xl px-4 pt-8 pb-16 sm:px-6 sm:pt-12">
        <p className="eyebrow">{t("eyebrow")}</p>
        <h1 className="mt-2 text-[36px] sm:text-[48px]">{t("title")}</h1>
        <p className="mt-3 mb-6 max-w-2xl text-muted">{t("intro")}</p>
        <Suspense fallback={<ListingGridSkeleton />}>
          <ListingGrid />
        </Suspense>
      </main>
    </>
  );
}
