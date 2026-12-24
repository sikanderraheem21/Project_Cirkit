import { failure, ok, requireActor } from "@/lib/mentor/http";
import { resolveThread } from "@/lib/mentor/threads";

/** POST → the question is solved (the student, or the mentor who answered). */
export async function POST(
  request: Request,
  ctx: RouteContext<"/api/mentor/threads/[id]/resolve">,
) {
  const actor = await requireActor(request, ["STUDENT", "MENTOR"]);
  if (actor instanceof Response) return actor;
  const result = await resolveThread(actor, (await ctx.params).id);
  return result.ok ? ok({}) : failure(result.reason);
}
