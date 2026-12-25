import { PackageOpen } from "lucide-react";
import { getFormatter, getTranslations } from "next-intl/server";
import { EXAMPLE_LISTINGS } from "@/lib/marketplace/example-listings";
import { listListings } from "@/lib/marketplace/list-listings";
import { ListingCard } from "./listing-card";

/** Reads the listings per request, so it sits inside <Suspense> on the page. */
export async function ListingGrid() {
  const [listings, t, format] = await Promise.all([
    listListings(),
    getTranslations("marketplace.list"),
    getFormatter(),
  ]);

  const now = new Date();
  // Nothing shared yet: say so, and show three made-up examples, each marked as one.
  if (listings.length === 0) {
    return (
      <>
        <div className="mb-6 flex flex-col items-start gap-2 rounded-card border border-dashed border-border-input p-6">
          <PackageOpen aria-hidden="true" className="size-8 text-muted" />
          <p className="font-semibold">{t("empty")}</p>
          <p className="text-sm text-muted">{t("emptyHint")}</p>
          <p className="text-sm text-muted">{t("examplesIntro")}</p>
        </div>
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {EXAMPLE_LISTINGS.map(({ key, photoUrl }) => (
            <li key={key}>
              <ListingCard
                listing={{
                  id: key,
                  name: t(`examples.${key}.name`),
                  description: t(`examples.${key}.description`),
                  area: t(`examples.${key}.area`),
                  photoUrl,
                  createdAt: now,
                }}
                added={t("example")}
              />
            </li>
          ))}
        </ul>
      </>
    );
  }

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
