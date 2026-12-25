import { BadgeCheck, CircleUserRound, MapPin } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { Chip } from "@/components/ui/chip";
import type { ListingCondition } from "@/lib/marketplace/conditions";
import { ConditionChip } from "./condition-chip";

type CardListing = { name: string; description: string; area: string; photoUrl: string };

type Props = {
  listing: CardListing;
  /** "Added 2 hours ago", or "Example" for the made-up cards. */
  added: string;
  /** Who shared it; the made-up examples have nobody. */
  owner?: string;
  mine?: boolean;
  /** "Sensors", "Other"…; the made-up examples have none. */
  category?: string;
  condition?: ListingCondition;
  /** "About 3 km away", once the viewer turned on "near me". */
  distance?: string;
  /** Opens the detail. Without it (the made-up examples) the card is not clickable. */
  onOpen?: () => void;
  /** The owner's "Mark as delivered" control. */
  children?: ReactNode;
};

/**
 * One shared part. The whole card opens the detail: the name is the real button and its tap area
 * stretches over the card; the owner's control sits above it. Text can be English or Urdu, so each
 * block picks its own direction.
 */
export function ListingCard({
  listing,
  added,
  owner,
  mine = false,
  category,
  condition,
  distance,
  onOpen,
  children,
}: Props) {
  const t = useTranslations("marketplace.list");

  return (
    <article
      className={`relative flex h-full flex-col overflow-hidden rounded-card border bg-surface ${
        mine ? "border-ink" : "border-line"
      } ${
        onOpen
          ? "transition-colors hover:border-ink has-[.card-open:focus-visible]:outline-2 has-[.card-open:focus-visible]:outline-offset-2 has-[.card-open:focus-visible]:outline-focus"
          : ""
      }`}
    >
      {/* Plain <img>: the photo is already shrunk to 1280 px on upload and served with a year-long cache. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={listing.photoUrl}
        alt={listing.name}
        width={640}
        height={480}
        loading="lazy"
        decoding="async"
        className="aspect-[4/3] w-full bg-paper object-cover"
      />
      <div className="flex flex-1 flex-col gap-2 p-4">
        {(mine || category || condition) && (
          <div className="flex flex-wrap gap-1.5">
            {condition && <ConditionChip condition={condition} />}
            {category && <Chip>{category}</Chip>}
            {mine && (
              <Chip tone="lime" icon={<BadgeCheck aria-hidden="true" className="size-3.5" />}>
                {t("yours")}
              </Chip>
            )}
          </div>
        )}
        <h2 dir="auto" className="text-[17px] leading-snug">
          {onOpen ? (
            <button
              type="button"
              onClick={onOpen}
              className="card-open text-start after:absolute after:inset-0 after:content-[''] focus-visible:outline-none"
            >
              {listing.name}
            </button>
          ) : (
            listing.name
          )}
        </h2>
        <p dir="auto" className="line-clamp-3 text-sm text-muted">
          {listing.description}
        </p>
        <div className="mt-auto flex flex-col gap-1 pt-2 text-[13px] text-muted">
          {owner && (
            <span className="inline-flex items-center gap-1">
              <CircleUserRound aria-hidden="true" className="size-3.5 shrink-0" />
              {t.rich("sharedBy", { name: owner, bdi: (chunks) => <bdi>{chunks}</bdi> })}
            </span>
          )}
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="inline-flex items-center gap-1">
              <MapPin aria-hidden="true" className="size-3.5 shrink-0" />
              <span dir="auto">{listing.area}</span>
            </span>
            {distance && <span>{distance}</span>}
            <span>{added}</span>
          </span>
        </div>
        {children && <div className="relative z-10">{children}</div>}
      </div>
    </article>
  );
}
