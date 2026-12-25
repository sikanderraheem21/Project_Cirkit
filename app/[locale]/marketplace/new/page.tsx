import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { SiteHeader } from "@/components/layout/site-header";
import { ShareGate, ShareGateSkeleton } from "@/components/marketplace/share-gate";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("marketplace.form");
  return { title: t("title") };
}

// The frame renders at once; who is signed in is read inside <Suspense> (it needs the cookie).
export default async function NewListingPage() {
  const t = await getTranslations("marketplace");

  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto max-w-2xl px-4 pt-8 pb-16 sm:px-6 sm:pt-12">
        <p className="eyebrow">{t("eyebrow")}</p>
        <h1 className="mt-2 text-[36px] sm:text-[48px]">{t("form.title")}</h1>
        <p className="mt-3 mb-8 text-muted">{t("form.intro")}</p>
        <Suspense fallback={<ShareGateSkeleton />}>
          <ShareGate />
        </Suspense>
      </main>
    </>
  );
}
