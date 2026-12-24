import "server-only";
import type { z } from "zod";
import type { AuthUser } from "./accounts";
import {
  authSecret,
  encodeSession,
  newSession,
  SESSION_COOKIE,
  sessionCookieOptions,
} from "./session";

/** What the auth routes answer. Field errors are keys the page turns into words (auth.error.*). */
export type AuthReply =
  | { ok: true; role: "student" | "volunteer" | "admin"; name: string }
  | {
      ok: false;
      reason: "invalid" | "taken" | "wrong" | "tooMany" | "origin";
      fields?: Record<string, string>;
    };

export const MAX_AUTH_BODY = 4 * 1024;

const REPLY_ROLE = { STUDENT: "student", MENTOR: "volunteer", ADMIN: "admin" } as const;

export function reply(body: AuthReply, status: number): Response {
  return Response.json(body, { status, headers: { "cache-control": "no-store" } });
}

/** Signed-in reply: sets the session cookie. */
export function signedIn(user: AuthUser, status = 200): Response {
  const res = reply(
    { ok: true, role: REPLY_ROLE[user.role], name: user.name },
    status,
  );
  const token = encodeSession(newSession(user), authSecret());
  res.headers.append("set-cookie", cookie(SESSION_COOKIE, token, sessionCookieOptions.maxAge));
  return res;
}

export function signedOut(): Response {
  const res = reply({ ok: true, role: "student", name: "" }, 200);
  res.headers.append("set-cookie", cookie(SESSION_COOKIE, "", 0));
  return res;
}

function cookie(name: string, value: string, maxAge: number): string {
  const o = sessionCookieOptions;
  return [
    `${name}=${value}`,
    `Path=${o.path}`,
    `Max-Age=${maxAge}`,
    "HttpOnly",
    "SameSite=Lax",
    ...(o.secure ? ["Secure"] : []),
  ].join("; ");
}

/** Refuse posts from other sites (a page elsewhere must not sign someone in or out here). */
export function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true; // same-origin fetches from older browsers may omit it
  try {
    return new URL(origin).host === new URL(request.url).host;
  } catch {
    return false;
  }
}

/** The first problem with each field: { username: "short" }. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    fields[key] ??= issue.message;
  }
  return fields;
}

/** The client's address for the attempt limit (behind a proxy, the first forwarded address). */
export function clientIp(request: Request): string {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
}
