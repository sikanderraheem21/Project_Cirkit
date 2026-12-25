import { z } from "zod";
import { LISTING_CATEGORIES } from "./categories";
import { LISTING_CONDITIONS } from "./conditions";
import { LISTING_LIMITS as L } from "./limits";

const text = (min: number, max: number) => z.string().trim().min(min).max(max);

/** Form fields arrive as strings; an empty or missing field means "not given". */
const optionalNumber = (min: number, max: number) =>
  z.preprocess(
    (v) => (v === "" || v === null || v === undefined ? undefined : Number(v)),
    z.number().min(min).max(max).optional(),
  );

/** The text and location fields of POST /api/marketplace (multipart). The photo is checked apart. */
export const ListingFieldsSchema = z
  .object({
    name: text(L.nameMin, L.nameMax),
    description: text(L.descriptionMin, L.descriptionMax),
    category: z.enum(LISTING_CATEGORIES),
    condition: z.enum(LISTING_CONDITIONS),
    area: text(L.areaMin, L.areaMax),
    latitude: optionalNumber(-90, 90),
    longitude: optionalNumber(-180, 180),
  })
  .refine((v) => (v.latitude === undefined) === (v.longitude === undefined), {
    message: "Send both latitude and longitude, or neither.",
    path: ["latitude"],
  });
export type ListingFields = z.infer<typeof ListingFieldsSchema>;

/** The form field a failure points at, so the form can show the message in the right place. */
export const ListingField = z.enum([
  "photo",
  "name",
  "description",
  "category",
  "condition",
  "area",
  "location",
]);
export type ListingField = z.infer<typeof ListingField>;

/** Maps the first key of a Zod issue path to a form field. */
export function listingFieldOf(key: PropertyKey | undefined): ListingField | undefined {
  if (key === "latitude" || key === "longitude") return "location";
  const parsed = ListingField.safeParse(key);
  return parsed.success ? parsed.data : undefined;
}

export const CreateListingResponseSchema = z.discriminatedUnion("ok", [
  z.object({ ok: z.literal(true), id: z.string() }),
  z.object({
    ok: z.literal(false),
    reason: z.enum([
      "invalid", // a field is missing or wrong: see `field`
      "too-large", // the request is bigger than the limit
      "bad-photo", // not a JPEG we can read
      "failed", // our side broke: try again
      "signIn", // only signed-in people can share (the owner marks it delivered)
      "notAllowed", // sent from another site
      "tooMany", // shared a lot in a short time
    ]),
    field: ListingField.optional(),
  }),
]);
export type CreateListingResponse = z.infer<typeof CreateListingResponseSchema>;

/** The [id] in /api/marketplace/[id]/delivered. */
export const ListingIdSchema = z.uuid();
