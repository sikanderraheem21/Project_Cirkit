import { failure, ok, requireActor } from "@/lib/mentor/http";
import { getThread } from "@/lib/mentor/threads";

/** GET → one thread as this person may see it. */
export async function GET(request: Request, ctx: RouteContext<"/api/mentor/threads/[id]">) {
  const actor = await requireActor(request, ["STUDENT", "MENTOR", "ADMIN"]);
  if (actor instanceof Response) return actor;
  const thread = await getThread(actor, (await ctx.params).id);
  return thread ? ok({ thread }) : failure("notFound");
}
