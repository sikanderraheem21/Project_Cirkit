// Listing categories: the parts library's, plus "other" for chargers, wires and old gadgets.
// Plain constants (no Zod), so the upload form and the filters can import them.
import { PART_CATEGORIES } from "@/lib/parts/categories";

export const LISTING_CATEGORIES = [...PART_CATEGORIES, "other"] as const;
export type ListingCategory = (typeof LISTING_CATEGORIES)[number];

/** The database stores the enum in capitals (ListingCategory in prisma/schema.prisma). */
export const toDbCategory = (c: ListingCategory) => c.toUpperCase() as Uppercase<ListingCategory>;
export const fromDbCategory = (c: string) => c.toLowerCase() as ListingCategory;
