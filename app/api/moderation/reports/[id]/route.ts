import { failure, ok, readBody, requireActor } from "@/lib/mentor/http";
import { closeReport } from "@/lib/mentor/reports";
import { CloseReportSchema } from "@/lib/mentor/schema";

/** POST { hideMessage } → an admin closes a report, optionally hiding the message from everyone. */
export async function POST(request: Request, ctx: RouteContext<"/api/moderation/reports/[id]">) {
  const actor = await requireActor(request, ["ADMIN"]);
  if (actor instanceof Response) return actor;
  const input = await readBody(request, CloseReportSchema);
  if (input instanceof Response) return input;
  return (await closeReport(actor, (await ctx.params).id, input.hideMessage))
    ? ok({})
    : failure("notFound");
}
