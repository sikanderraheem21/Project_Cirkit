import { failure, ok, readBody, requireActor } from "@/lib/mentor/http";
import { deleteProject, renameProject, updateProject } from "@/lib/saved/projects";
import { knownParts, ProjectIdSchema, RenameSchema, SaveSchema } from "@/lib/saved/schema";

type Ctx = RouteContext<"/api/projects/[id]">;
const ROLES = ["STUDENT", "MENTOR", "ADMIN"] as const;
/** The code alone may be 64 KB (the compiler's limit), and the circuit comes with it. */
const MAX_BODY = 256 * 1024;

/** The signed-in person's id and the project id from the address, or a failure to send back. */
async function owner(request: Request, ctx: Ctx) {
  const actor = await requireActor(request, [...ROLES]);
  if (actor instanceof Response) return actor;
  const id = ProjectIdSchema.safeParse((await ctx.params).id);
  return id.success ? { ownerId: actor.id, id: id.data } : failure("notFound");
}

/** PUT Save → { ok }. Writes the lab's circuit and code over the saved project. Owner only. */
export async function PUT(request: Request, ctx: Ctx) {
  const who = await owner(request, ctx);
  if (who instanceof Response) return who;
  const save = await readBody(request, SaveSchema, MAX_BODY);
  if (save instanceof Response) return save;
  if (!knownParts(save.netlist)) return failure("invalid");
  return (await updateProject(who.ownerId, who.id, save)) ? ok({}) : failure("notFound");
}

/** PATCH { title } → { ok }. Renames a project. Owner only. */
export async function PATCH(request: Request, ctx: Ctx) {
  const who = await owner(request, ctx);
  if (who instanceof Response) return who;
  const body = await readBody(request, RenameSchema);
  if (body instanceof Response) return body;
  return (await renameProject(who.ownerId, who.id, body.title)) ? ok({}) : failure("notFound");
}

/** DELETE → { ok }. Takes a project off its owner's list. */
export async function DELETE(request: Request, ctx: Ctx) {
  const who = await owner(request, ctx);
  if (who instanceof Response) return who;
  return (await deleteProject(who.ownerId, who.id)) ? ok({}) : failure("notFound");
}
