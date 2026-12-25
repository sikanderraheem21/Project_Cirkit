// Search, filters and sorting for the Marketplace feed. They run in the browser on the live list,
// so results are instant and keep up as new parts arrive. Pure and Zod-free, so easy to test.
import { normalise } from "@/lib/parts/search";
import type { ListingCategory } from "./categories";
import type { FeedListing } from "./feed";

export const DISTANCES_KM = [2, 5, 10, 25] as const;
export const POSTED_WITHIN = ["day", "week", "month"] as const;
export const SORTS = ["newest", "oldest", "nearest"] as const;

export type Point = { latitude: number; longitude: number };
export type Posted = (typeof POSTED_WITHIN)[number] | "any";
export type Sort = (typeof SORTS)[number];

export type FeedFilter = {
  query: string;
  category: ListingCategory | "all";
  /** Only parts within this many km of the viewer; null for any distance. */
  withinKm: number | null;
  posted: Posted;
  sort: Sort;
};

export const NO_FILTER: FeedFilter = {
  query: "",
  category: "all",
  withinKm: null,
  posted: "any",
  sort: "newest",
};

const DAY_MS = 24 * 60 * 60 * 1000;
const POSTED_MS: Record<Exclude<Posted, "any">, number> = {
  day: DAY_MS,
  week: 7 * DAY_MS,
  month: 30 * DAY_MS,
};

/** Straight-line distance in km (haversine). Both points are already rounded to about 1 km. */
export function distanceKm(a: Point, b: Point): number {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = rad(b.latitude - a.latitude);
  const dLon = rad(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/** How far a part is from the viewer, or null when either has no location. */
export function distanceTo(listing: FeedListing, here: Point | null): number | null {
  if (!here || listing.latitude === null || listing.longitude === null) return null;
  return distanceKm(here, { latitude: listing.latitude, longitude: listing.longitude });
}

/** True when anything differs from "show everything, newest first". */
export function isFiltered(filter: FeedFilter): boolean {
  return (
    filter.query.trim() !== "" ||
    filter.category !== "all" ||
    filter.withinKm !== null ||
    filter.posted !== "any" ||
    filter.sort !== "newest"
  );
}

/** Distance and "nearest" need the viewer's location. */
export const needsLocation = (filter: FeedFilter) =>
  filter.withinKm !== null || filter.sort === "nearest";

/**
 * The parts that match, in the chosen order. Every search word must appear in the name,
 * description, area, owner or category. Without the viewer's location, distance is ignored and
 * "nearest" falls back to newest; parts with no location never pass a distance filter.
 */
export function filterFeed(
  listings: readonly FeedListing[],
  filter: FeedFilter,
  here: Point | null,
  now: Date,
): FeedListing[] {
  const words = normalise(filter.query).split(/\s+/).filter(Boolean);
  const matches = listings.filter((l) => {
    if (filter.category !== "all" && l.category !== filter.category) return false;
    if (
      filter.posted !== "any" &&
      now.getTime() - new Date(l.createdAt).getTime() > POSTED_MS[filter.posted]
    ) {
      return false;
    }
    if (filter.withinKm !== null && here) {
      const d = distanceTo(l, here);
      if (d === null || d > filter.withinKm) return false;
    }
    if (words.length === 0) return true;
    const haystack = normalise(`${l.name} ${l.description} ${l.area} ${l.owner} ${l.category}`);
    return words.every((w) => haystack.includes(w));
  });

  const newest = (a: FeedListing, b: FeedListing) => b.createdAt.localeCompare(a.createdAt);
  if (filter.sort === "oldest") return matches.sort((a, b) => newest(b, a));
  if (filter.sort === "nearest" && here) {
    return matches.sort((a, b) => {
      const da = distanceTo(a, here) ?? Infinity;
      const db = distanceTo(b, here) ?? Infinity;
      return da - db || newest(a, b);
    });
  }
  return matches.sort(newest);
}
