import { failure, ok, requireActor } from "@/lib/mentor/http";
import { mentorQueue, studentThreads } from "@/lib/mentor/threads";

/** GET → a student's own questions, or a verified mentor's queue. */
export async function GET(request: Request) {
  const actor = await requireActor(request, ["STUDENT", "MENTOR"]);
  if (actor instanceof Response) return actor;
  if (actor.role === "STUDENT") return ok({ threads: await studentThreads(actor) });
  if (!actor.verified) return failure("notAllowed");
  return ok(await mentorQueue(actor));
}
