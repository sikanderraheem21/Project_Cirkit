import { Store, Swords } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { AccountMenu, AccountMenuFallback } from "@/components/auth/account-menu";
import { MarketplaceLink } from "@/components/marketplace/marketplace-link";
import { Link } from "@/i18n/navigation";
import { LocaleSwitcher } from "./locale-switcher";
import { Logo } from "./logo";

export async function SiteHeader() {
  const t = await getTranslations("nav");

  return (
    <header className="border-b border-line bg-paper">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <Link
          href="/"
          className="inline-flex min-h-11 shrink-0 items-center rounded-input"
          aria-label="Cirkit"
        >
          <Logo label="" />
        </Link>
        <div className="flex items-center gap-1 sm:gap-2">
          {/* One nav for both links, so the Marketplace link (members only) adds no second landmark. */}
          <nav aria-label={t("label")} className="flex items-center">
            {/* Not on phones: the header has no room left at 360 px. Home's footer links there. */}
            <Link
              href="/arena"
              className="hidden min-h-11 min-w-11 items-center justify-center gap-2 rounded-input px-3 text-sm font-medium text-muted hover:text-ink sm:inline-flex"
            >
              <Swords size={20} aria-hidden="true" />
              {t("arena")}
            </Link>
            {/* Members only: signed-out visitors (on Home or anywhere) do not see the Marketplace. */}
            <Suspense fallback={null}>
              <MarketplaceLink className="inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-input px-2 text-sm font-medium text-muted hover:text-ink sm:px-3">
                {/* Icon only on phones so the header fits at 360 px; the label stays for screen readers. */}
                <Store size={20} aria-hidden="true" />
                <span className="sr-only sm:not-sr-only">{t("marketplace")}</span>
              </MarketplaceLink>
            </Suspense>
          </nav>
          <Suspense fallback={<AccountMenuFallback />}>
            <AccountMenu />
          </Suspense>
          {/* It reads the address, which an unknown page only has at request time (Next docs, usePathname,
              read 2026-12-28). The placeholder keeps its place. */}
          <Suspense fallback={<span aria-hidden="true" className="inline-block min-h-11 w-32" />}>
            <LocaleSwitcher />
          </Suspense>
        </div>
      </div>
    </header>
  );
}
