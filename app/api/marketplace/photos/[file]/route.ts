import { readFile } from "node:fs/promises";
import { PHOTO_FILE, photoPath } from "@/lib/marketplace/photos";
import { requireActor } from "@/lib/mentor/http";

const notFound = () => new Response("Not found", { status: 404 });

/**
 * GET a listing photo, for signed-in members only (the Marketplace is members-only). A photo never
 * changes once saved, so the member's own browser may keep it for a year, but no shared cache may.
 */
export async function GET(request: Request, ctx: RouteContext<"/api/marketplace/photos/[file]">) {
  const actor = await requireActor(request, ["STUDENT", "MENTOR", "ADMIN"]);
  if (actor instanceof Response) return actor;
  const { file } = await ctx.params;
  if (!PHOTO_FILE.test(file)) return notFound();
  try {
    const data = await readFile(photoPath(file));
    return new Response(new Uint8Array(data), {
      headers: {
        "content-type": "image/jpeg",
        "cache-control": "private, max-age=31536000, immutable",
        "x-content-type-options": "nosniff",
      },
    });
  } catch {
    return notFound();
  }
}
