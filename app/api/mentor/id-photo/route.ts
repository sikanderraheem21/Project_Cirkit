import { readLimitedBytes } from "@/lib/http/read-limited";
import { LISTING_LIMITS } from "@/lib/marketplace/limits";
import { failure, idPhotoLimiter, ok, requireActor } from "@/lib/mentor/http";
import { saveIdPhoto } from "@/lib/mentor/volunteers";

/** The photo (shrunk on the phone) plus room for the multipart boundaries. */
const MAX_BODY_BYTES = LISTING_LIMITS.photoMaxBytes + 16 * 1024;

/** POST multipart { photo } → a volunteer's ID photo, for an admin to check. */
export async function POST(request: Request) {
  const actor = await requireActor(request, ["MENTOR"]);
  if (actor instanceof Response) return actor;
  if (!(await idPhotoLimiter.hit(actor.id))) return failure("tooMany");
  const bytes = await readLimitedBytes(request, MAX_BODY_BYTES);
  if (bytes === null) return failure("badPhoto");
  let photo: FormDataEntryValue | null;
  try {
    const headers = { "content-type": request.headers.get("content-type") ?? "" };
    photo = (await new Response(bytes, { headers }).formData()).get("photo");
  } catch {
    return failure("invalid");
  }
  if (!(photo instanceof File) || photo.size === 0) return failure("badPhoto");
  const result = await saveIdPhoto(actor, new Uint8Array(await photo.arrayBuffer()));
  return result.ok ? ok({}, 201) : failure(result.reason);
}
