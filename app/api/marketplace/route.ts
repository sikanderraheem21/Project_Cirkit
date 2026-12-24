import { readLimitedBytes } from "@/lib/http/read-limited";
import { createListing } from "@/lib/marketplace/create-listing";
import { LISTING_LIMITS } from "@/lib/marketplace/limits";
import {
  ListingFieldsSchema,
  listingFieldOf,
  type CreateListingResponse,
} from "@/lib/marketplace/schema";

const json = (body: CreateListingResponse, status = 200) =>
  Response.json(body, { status, headers: { "cache-control": "no-store" } });

/** The photo plus room for the text fields and multipart boundaries. */
const MAX_BODY_BYTES = LISTING_LIMITS.photoMaxBytes + 64 * 1024;

/** POST multipart { photo, name, description, area, latitude?, longitude? } → CreateListingResponse. */
export async function POST(request: Request) {
  const bytes = await readLimitedBytes(request, MAX_BODY_BYTES);
  if (bytes === null) return json({ ok: false, reason: "too-large", field: "photo" }, 413);

  let form: FormData;
  try {
    const headers = { "content-type": request.headers.get("content-type") ?? "" };
    form = await new Response(bytes, { headers }).formData();
  } catch {
    return json({ ok: false, reason: "invalid" }, 400);
  }

  const photo = form.get("photo");
  if (!(photo instanceof File) || photo.size === 0) {
    return json({ ok: false, reason: "invalid", field: "photo" }, 400);
  }

  const parsed = ListingFieldsSchema.safeParse({
    name: form.get("name"),
    description: form.get("description"),
    area: form.get("area"),
    latitude: form.get("latitude"),
    longitude: form.get("longitude"),
  });
  if (!parsed.success) {
    const field = listingFieldOf(parsed.error.issues[0]?.path[0]);
    return json({ ok: false, reason: "invalid", field }, 400);
  }

  try {
    const result = await createListing(parsed.data, new Uint8Array(await photo.arrayBuffer()));
    return json(result, result.ok ? 201 : 400);
  } catch {
    return json({ ok: false, reason: "failed" }, 500);
  }
}
