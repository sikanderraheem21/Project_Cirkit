import { Check } from "lucide-react";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { SignInForm } from "@/components/auth/sign-in-form";
import { SiteHeader } from "@/components/layout/site-header";
import { SignatureCard } from "@/components/ui/signature-card";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth");
  return { title: t("metaTitle") };
}

const POINTS = ["free", "offline", "languages", "noAds"] as const;

export default async function SignInPage() {
  const [t, locale] = await Promise.all([getTranslations("auth"), getLocale()]);

  return (
    <>
      <SiteHeader />
      <main
        id="main"
        className="mx-auto grid max-w-5xl gap-6 px-4 pt-6 pb-16 sm:px-6 sm:pt-12 lg:grid-cols-[2fr_3fr] lg:items-start"
      >
        <section className="rounded-card bg-ws-panel p-5 text-ws-text sm:p-6">
          <p className="text-2xl leading-snug font-semibold sm:text-[28px]">{t("panel.mission")}</p>
          <ul className="mt-5 grid grid-cols-2 gap-3 text-sm text-ws-muted lg:grid-cols-1">
            {POINTS.map((point) => (
              <li key={point} className="flex items-center gap-2">
                <Check aria-hidden="true" className="size-4 shrink-0 text-lime" strokeWidth={3} />
                {t(`panel.${point}`)}
              </li>
            ))}
          </ul>
        </section>
        <div>
          <h1 className="mb-5 text-[32px] sm:text-[40px]">{t("title")}</h1>
          <SignatureCard>
            <SignInForm locale={locale} />
          </SignatureCard>
        </div>
      </main>
    </>
  );
}
