import { failure, ok, readBody, requireActor } from "@/lib/mentor/http";
import { DecideSchema } from "@/lib/mentor/schema";
import { decideVolunteer } from "@/lib/mentor/volunteers";

/** POST { userId, decision } → an admin verifies or rejects a volunteer. Their ID photo is deleted. */
export async function POST(request: Request) {
  const actor = await requireActor(request, ["ADMIN"]);
  if (actor instanceof Response) return actor;
  const input = await readBody(request, DecideSchema);
  if (input instanceof Response) return input;
  return (await decideVolunteer(actor, input.userId, input.decision))
    ? ok({})
    : failure("notFound");
}
