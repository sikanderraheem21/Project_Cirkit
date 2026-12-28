import { failure, messageLimiter, ok, readBody, requireActor } from "@/lib/mentor/http";
import { MessageSchema } from "@/lib/mentor/schema";
import { postMessage } from "@/lib/mentor/threads";

/** POST { body } → a reply. Contact details are hidden before anyone else sees it. */
export async function POST(
  request: Request,
  ctx: RouteContext<"/api/mentor/threads/[id]/messages">,
) {
  const actor = await requireActor(request, ["STUDENT", "MENTOR"]);
  if (actor instanceof Response) return actor;
  const input = await readBody(request, MessageSchema);
  if (input instanceof Response) return input;
  if (!(await messageLimiter.hit(actor.id))) return failure("tooMany");
  const result = await postMessage(actor, (await ctx.params).id, input.body);
  return result.ok ? ok({}, 201) : failure(result.reason);
}
