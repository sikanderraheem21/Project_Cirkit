import { readFile } from "node:fs/promises";
import { PHOTO_FILE, photoPath } from "@/lib/marketplace/photos";

const notFound = () => new Response("Not found", { status: 404 });

/** GET a listing photo. A photo never changes once saved, so browsers may keep it for a year. */
export async function GET(_request: Request, ctx: RouteContext<"/api/marketplace/photos/[file]">) {
  const { file } = await ctx.params;
  if (!PHOTO_FILE.test(file)) return notFound();
  try {
    const data = await readFile(photoPath(file));
    return new Response(new Uint8Array(data), {
      headers: {
        "content-type": "image/jpeg",
        "cache-control": "public, max-age=31536000, immutable",
        "x-content-type-options": "nosniff",
      },
    });
  } catch {
    return notFound();
  }
}
