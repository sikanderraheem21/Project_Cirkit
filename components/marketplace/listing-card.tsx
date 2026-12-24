import { MapPin } from "lucide-react";
import type { ListingCardData } from "@/lib/marketplace/list-listings";

type Props = { listing: ListingCardData; added: string };

/** One shared part. Text can be English or Urdu, so each block picks its own direction. */
export function ListingCard({ listing, added }: Props) {
  return (
    <article className="flex h-full flex-col overflow-hidden rounded-card border border-line bg-surface">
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
        <h2 dir="auto" className="text-[17px] leading-snug">
          {listing.name}
        </h2>
        <p dir="auto" className="line-clamp-3 text-sm text-muted">
          {listing.description}
        </p>
        <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 pt-2 text-[13px] text-muted">
          <span className="inline-flex items-center gap-1">
            <MapPin aria-hidden="true" className="size-3.5 shrink-0" />
            <span dir="auto">{listing.area}</span>
          </span>
          <span>{added}</span>
        </div>
      </div>
    </article>
  );
}
