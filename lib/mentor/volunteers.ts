import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { db } from "@/lib/db";
import { stripJpegMetadata } from "@/lib/marketplace/jpeg";
import type { Actor } from "./access";

/**
 * Volunteer verification (M7): a volunteer uploads a photo of their ID, an admin looks at it and
 * verifies or rejects them, and the photo is deleted. ID photos live in UPLOADS_DIR/ids, never in
 * `public/` or the database, and only admins can open them.
 */

const ID_FILE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$/;

function idPhotoPath(file: string): string {
  if (!ID_FILE.test(file)) throw new Error("Bad ID photo name.");
  return path.join(
    path.resolve(/* turbopackIgnore: true */ process.env.UPLOADS_DIR ?? "uploads"),
    "ids",
    file,
  );
}

const removeFile = (file: string | null) =>
  file ? unlink(idPhotoPath(file)).catch(() => undefined) : Promise.resolve();

export type VolunteerStatus = {
  verification: "PENDING" | "VERIFIED" | "REJECTED";
  idSubmitted: boolean;
};

export async function volunteerStatus(mentor: Actor): Promise<VolunteerStatus | null> {
  if (mentor.role !== "MENTOR") return null;
  const p = await db.mentorProfile.findUnique({
    where: { userId: mentor.id },
    select: { verification: true, idPhotoFile: true },
  });
  return p && { verification: p.verification, idSubmitted: p.idPhotoFile !== null };
}

export type IdPhotoResult = { ok: true } | { ok: false; reason: "notAllowed" | "badPhoto" };

/** Saves (or replaces) a volunteer's ID photo, metadata stripped. A rejected volunteer may try again. */
export async function saveIdPhoto(mentor: Actor, photo: Uint8Array): Promise<IdPhotoResult> {
  if (mentor.role !== "MENTOR") return { ok: false, reason: "notAllowed" };
  const profile = await db.mentorProfile.findUnique({
    where: { userId: mentor.id },
    select: { id: true, verification: true, idPhotoFile: true },
  });
  if (!profile || profile.verification === "VERIFIED") return { ok: false, reason: "notAllowed" };
  const jpeg = stripJpegMetadata(photo);
  if (!jpeg) return { ok: false, reason: "badPhoto" };

  const file = `${randomUUID()}.jpg`;
  const full = idPhotoPath(file);
  await mkdir(path.dirname(full), { recursive: true });
  await writeFile(full, jpeg);
  try {
    await db.mentorProfile.update({
      where: { id: profile.id },
      data: { idPhotoFile: file, idSubmittedAt: new Date(), verification: "PENDING" },
    });
  } catch (error) {
    await removeFile(file);
    throw error;
  }
  await removeFile(profile.idPhotoFile);
  return { ok: true };
}

export type PendingVolunteer = {
  userId: string;
  name: string;
  email: string | null;
  languages: string[];
  joinedAt: string;
  submittedAt: string | null;
  hasPhoto: boolean;
};

/** Volunteers waiting for an admin, oldest first. */
export async function pendingVolunteers(admin: Actor): Promise<PendingVolunteer[]> {
  if (admin.role !== "ADMIN") return [];
  const rows = await db.mentorProfile.findMany({
    where: { verification: "PENDING", deletedAt: null, user: { deletedAt: null } },
    orderBy: [{ idSubmittedAt: "asc" }, { createdAt: "asc" }],
    take: 100,
    select: {
      userId: true,
      languages: true,
      createdAt: true,
      idSubmittedAt: true,
      idPhotoFile: true,
      user: { select: { name: true, email: true } },
    },
  });
  return rows.map((r) => ({
    userId: r.userId,
    name: r.user.name,
    email: r.user.email,
    languages: Array.isArray(r.languages) ? r.languages.map(String) : [],
    joinedAt: r.createdAt.toISOString(),
    submittedAt: r.idSubmittedAt?.toISOString() ?? null,
    hasPhoto: r.idPhotoFile !== null,
  }));
}

/** The ID photo bytes, for an admin only. */
export async function readIdPhoto(admin: Actor, userId: string): Promise<Uint8Array | null> {
  if (admin.role !== "ADMIN") return null;
  const p = await db.mentorProfile.findUnique({ where: { userId }, select: { idPhotoFile: true } });
  if (!p?.idPhotoFile) return null;
  return readFile(idPhotoPath(p.idPhotoFile)).catch(() => null);
}

/** An admin verifies or rejects a volunteer; the ID photo is deleted either way. */
export async function decideVolunteer(
  admin: Actor,
  userId: string,
  decision: "verify" | "reject",
): Promise<boolean> {
  if (admin.role !== "ADMIN") return false;
  const p = await db.mentorProfile.findUnique({
    where: { userId },
    select: { id: true, idPhotoFile: true },
  });
  // Verifying needs an ID to have been seen.
  if (!p || (decision === "verify" && !p.idPhotoFile)) return false;
  await db.mentorProfile.update({
    where: { id: p.id },
    data: {
      verification: decision === "verify" ? "VERIFIED" : "REJECTED",
      idPhotoFile: null,
      ...(decision === "verify" ? { trustLevel: 2 } : {}),
    },
  });
  await removeFile(p.idPhotoFile);
  return true;
}
