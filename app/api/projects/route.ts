import { failure, ok, readBody, requireActor } from "@/lib/mentor/http";
import { createProject } from "@/lib/saved/projects";
import { knownParts, SaveSchema } from "@/lib/saved/schema";

/** The code alone may be 64 KB (the compiler's limit), and the circuit comes with it. */
const MAX_BODY = 256 * 1024;

/** POST Save → { ok, id }. A signed-in person saves the lab's circuit and code as a new project. */
export async function POST(request: Request) {
  const actor = await requireActor(request, ["STUDENT", "MENTOR", "ADMIN"]);
  if (actor instanceof Response) return actor;
  const save = await readBody(request, SaveSchema, MAX_BODY);
  if (save instanceof Response) return save;
  if (!knownParts(save.netlist)) return failure("invalid");
  const id = await createProject(actor.id, save);
  // 409: the account already holds as many projects as it may (lib/saved/limits.ts).
  if (id === "full") {
    return Response.json(
      { ok: false, reason: "full" },
      { status: 409, headers: { "cache-control": "no-store" } },
    );
  }
  return ok({ id }, 201);
}
