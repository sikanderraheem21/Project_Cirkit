import { readFile } from "node:fs/promises";
import { currentSession } from "@/lib/auth/current";
import { PHOTO_FILE, photoPath } from "@/lib/marketplace/photos";

const notFound = () => new Response("Not found", { status: 404 });

/**
 * GET a listing photo, for signed-in members only (the Marketplace is members-only). A photo never
 * changes once saved, so the member's own browser may keep it for a year, but no shared cache may.
 */
export async function GET(_request: Request, ctx: RouteContext<"/api/marketplace/photos/[file]">) {
  if (!(await currentSession())) return new Response("Sign in to see this photo.", { status: 401 });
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
