import { PackageOpen } from "lucide-react";
import { getFormatter, getTranslations } from "next-intl/server";
import { listListings } from "@/lib/marketplace/list-listings";
import { ListingCard } from "./listing-card";

/** Reads the listings per request, so it sits inside <Suspense> on the page. */
export async function ListingGrid() {
  const [listings, t, format] = await Promise.all([
    listListings(),
    getTranslations("marketplace.list"),
    getFormatter(),
  ]);

  if (listings.length === 0) {
    return (
      <div className="flex flex-col items-start gap-2 rounded-card border border-dashed border-border-input p-6">
        <PackageOpen aria-hidden="true" className="size-8 text-muted" />
        <p className="font-semibold">{t("empty")}</p>
        <p className="text-sm text-muted">{t("emptyHint")}</p>
      </div>
    );
  }

  const now = new Date();
  return (
    <>
      <p className="mb-4 text-sm text-muted">{t("count", { count: listings.length })}</p>
      <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {listings.map((listing) => (
          <li key={listing.id}>
            <ListingCard
              listing={listing}
              added={t("added", { time: format.relativeTime(listing.createdAt, now) })}
            />
          </li>
        ))}
      </ul>
    </>
  );
}
