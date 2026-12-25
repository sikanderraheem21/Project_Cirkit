import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { Logo } from "@/components/layout/logo";
import { MarketplaceLink } from "@/components/marketplace/marketplace-link";
import { Link } from "@/i18n/navigation";

const LINK =
  "inline-flex min-h-11 items-center rounded-input px-3 text-sm font-medium text-muted hover:text-ink";

export async function LandingFooter() {
  const t = await getTranslations("landing.footer");
  const nav = await getTranslations("nav");
  return (
    <footer className="border-t border-line">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 py-10 sm:flex-row sm:items-center sm:gap-6 sm:px-6">
        <Logo label="Cirkit" />
        <p className="text-sm text-muted sm:flex-1">{t("line")}</p>
        <nav aria-label={t("label")} className="-ms-3 flex flex-wrap sm:ms-0">
          <Link href="/library" className={LINK}>
            {t("library")}
          </Link>
          <Link href="/arena" className={LINK}>
            {nav("arena")}
          </Link>
          {/* Members only, like the header link. */}
          <Suspense fallback={null}>
            <MarketplaceLink className={LINK}>{nav("marketplace")}</MarketplaceLink>
          </Suspense>
          <Link href="/sign-in" className={LINK}>
            {t("volunteer")}
          </Link>
        </nav>
      </div>
    </footer>
  );
}
