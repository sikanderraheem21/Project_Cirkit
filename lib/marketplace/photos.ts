import "server-only";
import path from "node:path";

/** Photo files are named `<listing id>.jpg`; anything else is refused, so no path can escape the folder. */
export const PHOTO_FILE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$/;

/** Uploaded photos live outside `public/`, in UPLOADS_DIR (Docker: /data/uploads, next to the database). */
export function photoPath(file: string): string {
  return path.join(path.resolve(process.env.UPLOADS_DIR ?? "uploads"), file);
}
