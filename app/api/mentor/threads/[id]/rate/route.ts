import { failure, ok, readBody, requireActor } from "@/lib/mentor/http";
import { RateSchema } from "@/lib/mentor/schema";
import { rateAiAnswer } from "@/lib/mentor/threads";

/** POST { verdict, note? } → a mentor's check of the AI's answer (FR-5.5). */
export async function POST(request: Request, ctx: RouteContext<"/api/mentor/threads/[id]/rate">) {
  const actor = await requireActor(request, ["MENTOR"]);
  if (actor instanceof Response) return actor;
  const input = await readBody(request, RateSchema);
  if (input instanceof Response) return input;
  const result = await rateAiAnswer(actor, (await ctx.params).id, input.verdict, input.note);
  return result.ok ? ok({}) : failure(result.reason);
}
