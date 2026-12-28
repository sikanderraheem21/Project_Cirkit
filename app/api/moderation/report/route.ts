import { failure, ok, readBody, reportLimiter, requireActor } from "@/lib/mentor/http";
import { reportMessage } from "@/lib/mentor/reports";
import { ReportSchema } from "@/lib/mentor/schema";

/** POST { messageId, reason } → a report an admin will look at (FR-8.6). */
export async function POST(request: Request) {
  const actor = await requireActor(request, ["STUDENT", "MENTOR"]);
  if (actor instanceof Response) return actor;
  const input = await readBody(request, ReportSchema);
  if (input instanceof Response) return input;
  if (!(await reportLimiter.hit(actor.id))) return failure("tooMany");
  return (await reportMessage(actor, input.messageId, input.reason))
    ? ok({}, 201)
    : failure("notFound");
}
