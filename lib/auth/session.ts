import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * A signed session cookie (no session table): base64url(JSON payload) + "." + HMAC-SHA256.
 * httpOnly, so page JavaScript never sees it. Signing out clears the cookie; there is no
 * server-side revocation yet, so sessions are kept short (14 days).
 */

export const SESSION_COOKIE = "cirkit_session";
export const SESSION_DAYS = 14;

/** Admins are made by `pnpm admin:create`, never by sign-up (M7). */
export type SessionRole = "STUDENT" | "MENTOR" | "ADMIN";
export type Session = {
  userId: string;
  role: SessionRole;
  /** What the header shows: a student's username or a volunteer's name. */
  name: string;
  /** Expiry, in seconds since 1970. */
  exp: number;
};

const sign = (data: string, secret: string) =>
  createHmac("sha256", secret).update(data).digest("base64url");

export function encodeSession(session: Session, secret: string): string {
  const data = Buffer.from(JSON.stringify(session)).toString("base64url");
  return `${data}.${sign(data, secret)}`;
}

export function decodeSession(token: string, secret: string, nowMs = Date.now()): Session | null {
  const [data, mac] = token.split(".");
  if (!data || !mac) return null;
  const expected = Buffer.from(sign(data, secret));
  const given = Buffer.from(mac);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const s = JSON.parse(Buffer.from(data, "base64url").toString()) as Partial<Session>;
    if (
      typeof s.userId !== "string" ||
      (s.role !== "STUDENT" && s.role !== "MENTOR" && s.role !== "ADMIN") ||
      typeof s.name !== "string" ||
      typeof s.exp !== "number" ||
      s.exp * 1000 <= nowMs
    ) {
      return null;
    }
    return { userId: s.userId, role: s.role, name: s.name, exp: s.exp };
  } catch {
    return null;
  }
}

/** A fixed secret is fine on a laptop; production refuses to start signing without a real one. */
const DEV_SECRET = "cirkit-dev-only-secret-do-not-deploy";
export function authSecret(): string {
  const secret = process.env.AUTH_SECRET;
  if (secret && secret.length >= 32) return secret;
  if (process.env.NODE_ENV === "production") {
    throw new Error("AUTH_SECRET must be set (32+ characters) in production.");
  }
  return DEV_SECRET;
}

export function newSession(user: { id: string; role: SessionRole; name: string }): Session {
  const exp = Math.floor(Date.now() / 1000) + SESSION_DAYS * 24 * 60 * 60;
  return { userId: user.id, role: user.role, name: user.name, exp };
}

export const sessionCookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: SESSION_DAYS * 24 * 60 * 60,
};
