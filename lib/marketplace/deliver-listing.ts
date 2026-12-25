import "server-only";
import { db } from "@/lib/db";
import type { Actor } from "@/lib/mentor/access";
import { canMarkDelivered } from "./feed";

/** The owner (or an admin) marks a part handed over; it leaves the feed. Marking it twice is fine. */
export async function markDelivered(
  actor: Actor,
  id: string,
): Promise<"ok" | "notFound" | "notAllowed"> {
  const listing = await db.listing.findFirst({
    where: { id, deletedAt: null },
    select: { uploaderId: true, status: true },
  });
  if (!listing) return "notFound";
  if (!canMarkDelivered(actor, listing.uploaderId)) return "notAllowed";
  if (listing.status === "DELIVERED") return "ok";
  await db.listing.update({
    where: { id },
    data: { status: "DELIVERED", deliveredAt: new Date() },
  });
  return "ok";
}
