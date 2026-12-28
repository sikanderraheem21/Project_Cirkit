import { askLimiter, failure, ok, readBody, requireActor } from "@/lib/mentor/http";
import { AskSchema } from "@/lib/mentor/schema";
import { askMentor } from "@/lib/mentor/threads";

/** POST Ask → { ok, id }. A signed-in student hands a question (with their project) to a mentor. */
export async function POST(request: Request) {
  const actor = await requireActor(request, ["STUDENT"]);
  if (actor instanceof Response) return actor;
  const ask = await readBody(request, AskSchema);
  if (ask instanceof Response) return ask;
  if (!(await askLimiter.hit(actor.id))) return failure("tooMany");
  return ok({ id: await askMentor(actor, ask) }, 201);
}
