import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { db } from "@/lib/db";
import { redactContacts } from "@/lib/moderation/redact";
import { toDbCategory } from "./categories";
import { toDbCondition } from "./conditions";
import { stripJpegMetadata } from "./jpeg";
import { roundCoordinate } from "./limits";
import { photoPath } from "./photos";
import type { CreateListingResponse, ListingFields } from "./schema";

const clean = (text: string) => redactContacts(text).text;
const rounded = (value: number | undefined) =>
  value === undefined ? null : roundCoordinate(value);

/** Saves the photo (metadata stripped) and the listing (contact details removed, location rounded). */
export async function createListing(
  fields: ListingFields,
  photo: Uint8Array,
  uploaderId: string,
): Promise<CreateListingResponse> {
  const jpeg = stripJpegMetadata(photo);
  if (!jpeg) return { ok: false, reason: "bad-photo", field: "photo" };

  const id = randomUUID();
  const photoFile = `${id}.jpg`;
  const file = photoPath(photoFile);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, jpeg);

  try {
    await db.listing.create({
      data: {
        id,
        name: clean(fields.name),
        description: clean(fields.description),
        category: toDbCategory(fields.category),
        condition: toDbCondition(fields.condition),
        area: clean(fields.area),
        latitude: rounded(fields.latitude),
        longitude: rounded(fields.longitude),
        photoFile,
        uploaderId,
      },
    });
  } catch (error) {
    await unlink(file).catch(() => undefined);
    throw error;
  }
  return { ok: true, id };
}
