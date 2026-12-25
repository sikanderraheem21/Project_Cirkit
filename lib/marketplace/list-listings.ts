import "server-only";
import { connection } from "next/server";
import { db } from "@/lib/db";
import { fromDbCategory } from "./categories";
import { fromDbCondition } from "./conditions";
import type { FeedListing } from "./feed";
import { photoUrl } from "./photos";

/** Enough for the demo; paging comes with the map. */
const MAX_LISTINGS = 60;

/**
 * Available parts, newest first, each with who shared it. Listings from before sign-in existed have
 * no owner and are left out: nobody could mark them delivered.
 */
export async function listFeed(viewerId: string | null): Promise<FeedListing[]> {
  // better-sqlite3 answers instantly, so without this the list would be frozen at build time.
  await connection();
  const rows = await db.listing.findMany({
    where: {
      deletedAt: null,
      status: "AVAILABLE",
      uploader: { is: { deletedAt: null } },
    },
    orderBy: { createdAt: "desc" },
    take: MAX_LISTINGS,
    select: {
      id: true,
      name: true,
      description: true,
      area: true,
      category: true,
      condition: true,
      latitude: true,
      longitude: true,
      photoFile: true,
      createdAt: true,
      uploaderId: true,
      uploader: { select: { username: true, name: true } },
    },
  });
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    description: row.description,
    area: row.area,
    category: fromDbCategory(row.category),
    condition: fromDbCondition(row.condition),
    latitude: row.latitude,
    longitude: row.longitude,
    photoUrl: photoUrl(row.photoFile),
    createdAt: row.createdAt.toISOString(),
    owner: row.uploader?.username ?? row.uploader?.name ?? "",
    mine: viewerId !== null && row.uploaderId === viewerId,
  }));
}
