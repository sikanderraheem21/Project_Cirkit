import "server-only";
import { connection } from "next/server";
import { db } from "@/lib/db";
import { photoUrl } from "./photos";

/** What a listing card needs. Text was cleaned of contact details when it was saved. */
export type ListingCardData = {
  id: string;
  name: string;
  description: string;
  area: string;
  photoUrl: string;
  createdAt: Date;
};

/** Enough for the demo; paging comes with the map. */
const MAX_LISTINGS = 60;

/** Newest listings first, skipping deleted ones. */
export async function listListings(): Promise<ListingCardData[]> {
  // better-sqlite3 answers instantly, so without this the list would be frozen at build time.
  await connection();
  const rows = await db.listing.findMany({
    where: { deletedAt: null },
    orderBy: { createdAt: "desc" },
    take: MAX_LISTINGS,
    select: {
      id: true,
      name: true,
      description: true,
      area: true,
      photoFile: true,
      createdAt: true,
    },
  });
  return rows.map(({ photoFile, ...row }) => ({ ...row, photoUrl: photoUrl(photoFile) }));
}
