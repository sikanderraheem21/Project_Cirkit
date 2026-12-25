import { createHash } from "node:crypto";
import { currentSession } from "@/lib/auth/current";
import { createLimiter } from "@/lib/auth/rate-limit";
import { readLimitedBytes } from "@/lib/http/read-limited";
import { createListing } from "@/lib/marketplace/create-listing";
import type { FeedReply } from "@/lib/marketplace/feed";
import { LISTING_LIMITS } from "@/lib/marketplace/limits";
import { listFeed } from "@/lib/marketplace/list-listings";
import {
  ListingFieldsSchema,
  listingFieldOf,
  type CreateListingResponse,
} from "@/lib/marketplace/schema";
import { requireActor } from "@/lib/mentor/http";

const json = (body: CreateListingResponse, status = 200) =>
  Response.json(body, { status, headers: { "cache-control": "no-store" } });

/** The photo plus room for the text fields and multipart boundaries. */
const MAX_BODY_BYTES = LISTING_LIMITS.photoMaxBytes + 64 * 1024;

/** Per person: plenty for real donations, too few for spam. */
const postLimiter = createLimiter(10, 60 * 60 * 1000);

/**
 * GET → FeedReply: the available parts, for signed-in members only. The page asks every few
 * seconds; when nothing changed the browser revalidates with the ETag and gets an empty 304.
 */
export async function GET(request: Request) {
  const session = await currentSession();
  if (!session) {
    const body: FeedReply = { ok: false, reason: "signIn" };
    return Response.json(body, { status: 401, headers: { "cache-control": "no-store" } });
  }
  const body: FeedReply = { ok: true, listings: await listFeed(session.userId) };
  const text = JSON.stringify(body);
  const etag = `"${createHash("sha1").update(text).digest("base64url")}"`;
  // The feed says which parts are yours, so it differs per person: never cache it for others.
  const headers = { "cache-control": "private, no-cache", etag, vary: "cookie" };
  if (request.headers.get("if-none-match") === etag) {
    return new Response(null, { status: 304, headers });
  }
  return new Response(text, { headers: { ...headers, "content-type": "application/json" } });
}

/**
 * POST multipart { photo, name, description, category, condition, area, latitude?, longitude? }
 * → CreateListingResponse.
 */
export async function POST(request: Request) {
  const actor = await requireActor(request, ["STUDENT", "MENTOR", "ADMIN"]);
  if (actor instanceof Response) return actor;
  if (!postLimiter.hit(actor.id)) return json({ ok: false, reason: "tooMany" }, 429);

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
    category: form.get("category"),
    condition: form.get("condition"),
    area: form.get("area"),
    latitude: form.get("latitude"),
    longitude: form.get("longitude"),
  });
  if (!parsed.success) {
    const field = listingFieldOf(parsed.error.issues[0]?.path[0]);
    return json({ ok: false, reason: "invalid", field }, 400);
  }

  try {
    const photoBytes = new Uint8Array(await photo.arrayBuffer());
    const result = await createListing(parsed.data, photoBytes, actor.id);
    return json(result, result.ok ? 201 : 400);
  } catch {
    return json({ ok: false, reason: "failed" }, 500);
  }
}
