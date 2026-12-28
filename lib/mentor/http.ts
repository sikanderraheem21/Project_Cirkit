import "server-only";
import type { z } from "zod";
import { currentSession } from "@/lib/auth/current";
import { sameOrigin } from "@/lib/auth/http";
import { readJson } from "@/lib/http/read-limited";
import { createSharedLimiter } from "@/lib/http/shared-limiter";
import type { Actor } from "./access";
import { actorFor } from "./threads";

/** What the mentor routes answer when something is wrong. The pages turn reasons into words. */
export type MentorFailure =
  | "signIn" // not signed in, or the account is gone
  | "notAllowed"
  | "notFound"
  | "invalid"
  | "tooMany"
  | "badPhoto";

const STATUS: Record<MentorFailure, number> = {
  signIn: 401,
  notAllowed: 403,
  notFound: 404,
  invalid: 400,
  tooMany: 429,
  badPhoto: 400,
};

export const ok = <T extends object>(body: T, status = 200) =>
  Response.json({ ok: true, ...body }, { status, headers: { "cache-control": "no-store" } });

export const failure = (reason: MentorFailure) =>
  Response.json(
    { ok: false, reason },
    { status: STATUS[reason], headers: { "cache-control": "no-store" } },
  );

/** The signed-in person (checked against the database), or a failure to send back. */
export async function requireActor(
  request: Request,
  roles: Actor["role"][],
): Promise<Actor | Response> {
  // Writes from another site must not act for a signed-in person.
  if (request.method !== "GET" && !sameOrigin(request)) return failure("notAllowed");
  const actor = await actorFor(await currentSession());
  if (!actor) return failure("signIn");
  if (!roles.includes(actor.role)) return failure("notAllowed");
  return actor;
}

const MAX_BODY = 64 * 1024;

/** A JSON body checked against a schema, or a failure to send back. */
export async function readBody<S extends z.ZodType>(
  request: Request,
  schema: S,
): Promise<z.infer<S> | Response> {
  const read = await readJson(request, MAX_BODY);
  if (!read.ok) return failure("invalid");
  const parsed = schema.safeParse(read.body);
  return parsed.success ? parsed.data : failure("invalid");
}

/** Per person: a few questions an hour, and enough messages for a real conversation. */
export const askLimiter = createSharedLimiter("ask", 5, 60 * 60 * 1000);
export const messageLimiter = createSharedLimiter("message", 30, 10 * 60 * 1000);
export const reportLimiter = createSharedLimiter("report", 10, 60 * 60 * 1000);
/** ID photos are large files: a few tries are enough. */
export const idPhotoLimiter = createSharedLimiter("id-photo", 10, 60 * 60 * 1000);
