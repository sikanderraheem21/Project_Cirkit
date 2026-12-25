// What state a shared part is in. Plain constants (no Zod), so the form and the cards can import them.

export const LISTING_CONDITIONS = ["works", "repair", "salvage"] as const;
export type ListingCondition = (typeof LISTING_CONDITIONS)[number];

/** The database stores the enum in capitals (ListingCondition in prisma/schema.prisma). */
export const toDbCondition = (c: ListingCondition) =>
  c.toUpperCase() as Uppercase<ListingCondition>;
export const fromDbCondition = (c: string) => c.toLowerCase() as ListingCondition;
