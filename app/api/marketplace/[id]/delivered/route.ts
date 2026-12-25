import { markDelivered } from "@/lib/marketplace/deliver-listing";
import { ListingIdSchema } from "@/lib/marketplace/schema";
import { failure, ok, requireActor } from "@/lib/mentor/http";

/** POST → DeliveredReply. The owner handed the part over in person; it leaves the feed. */
export async function POST(request: Request, ctx: RouteContext<"/api/marketplace/[id]/delivered">) {
  const actor = await requireActor(request, ["STUDENT", "MENTOR", "ADMIN"]);
  if (actor instanceof Response) return actor;
  const id = ListingIdSchema.safeParse((await ctx.params).id);
  if (!id.success) return failure("notFound");
  const result = await markDelivered(actor, id.data);
  return result === "ok" ? ok({}) : failure(result);
}
