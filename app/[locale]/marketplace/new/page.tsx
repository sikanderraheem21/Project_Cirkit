import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { SiteHeader } from "@/components/layout/site-header";
import { ListingForm } from "@/components/marketplace/listing-form";
import { SignatureCard } from "@/components/ui/signature-card";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("marketplace.form");
  return { title: t("title") };
}

export default async function NewListingPage() {
  const t = await getTranslations("marketplace");

  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto max-w-2xl px-4 pt-8 pb-16 sm:px-6 sm:pt-12">
        <p className="eyebrow">{t("eyebrow")}</p>
        <h1 className="mt-2 text-[36px] sm:text-[48px]">{t("form.title")}</h1>
        <p className="mt-3 mb-8 text-muted">{t("form.intro")}</p>
        <SignatureCard>
          <ListingForm />
        </SignatureCard>
      </main>
    </>
  );
}
