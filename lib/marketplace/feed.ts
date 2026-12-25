// The live Marketplace feed: what the server sends and how the page applies an update. Pure and
// Zod-free, so the browser can use it and it is easy to test.
import type { ListingCategory } from "./categories";
import type { ListingCondition } from "./conditions";

/** One available part, as the feed sends it. Text was cleaned of contact details when saved. */
export type FeedListing = {
  id: string;
  name: string;
  description: string;
  area: string;
  category: ListingCategory;
  condition: ListingCondition;
  /** Rounded to about 1 km when saved (null if the owner skipped it); used for "near me". */
  latitude: number | null;
  longitude: number | null;
  photoUrl: string;
  /** ISO date. */
  createdAt: string;
  /** Who shared it: a student's username or a volunteer's name. */
  owner: string;
  /** Shared by the person looking, so they can mark it delivered. */
  mine: boolean;
};

/** GET /api/marketplace (signed-in members only). */
export type FeedReply = { ok: true; listings: FeedListing[] } | { ok: false; reason: "signIn" };

/** POST /api/marketplace/[id]/delivered. */
export type DeliveredReply =
  { ok: true } | { ok: false; reason: "signIn" | "notAllowed" | "notFound" | "invalid" };

export type FeedState = { shown: FeedListing[]; waiting: FeedListing[] };

/**
 * Applies a fresh feed to what is on screen. Parts that were delivered disappear at once; new parts
 * wait behind a "show" button, so the list never jumps while someone is reading it. An empty screen
 * takes new parts straight away (there is nothing to jump).
 */
export function mergeFeed(shown: FeedListing[], fresh: FeedListing[]): FeedState {
  if (shown.length === 0) return { shown: fresh, waiting: [] };
  const freshById = new Map(fresh.map((l) => [l.id, l]));
  const shownIds = new Set(shown.map((l) => l.id));
  return {
    shown: shown.flatMap((l) => {
      const next = freshById.get(l.id);
      return next ? [next] : [];
    }),
    waiting: fresh.filter((l) => !shownIds.has(l.id)),
  };
}

/** Puts the waiting parts on screen, newest first. */
export function showWaiting(feed: FeedState): FeedState {
  return { shown: [...feed.waiting, ...feed.shown], waiting: [] };
}

/** The person who shared a part marks it delivered; an admin may too, to clear old or bad listings. */
export function canMarkDelivered(
  actor: { id: string; role: "STUDENT" | "MENTOR" | "ADMIN" },
  uploaderId: string | null,
): boolean {
  return actor.role === "ADMIN" || (uploaderId !== null && uploaderId === actor.id);
}
