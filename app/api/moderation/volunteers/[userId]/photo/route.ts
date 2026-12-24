import { failure, requireActor } from "@/lib/mentor/http";
import { readIdPhoto } from "@/lib/mentor/volunteers";

/** GET → a volunteer's ID photo, for admins only, never cached. */
export async function GET(
  request: Request,
  ctx: RouteContext<"/api/moderation/volunteers/[userId]/photo">,
) {
  const actor = await requireActor(request, ["ADMIN"]);
  if (actor instanceof Response) return actor;
  const photo = await readIdPhoto(actor, (await ctx.params).userId);
  if (!photo) return failure("notFound");
  return new Response(new Uint8Array(photo), {
    headers: {
      "content-type": "image/jpeg",
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    },
  });
}
