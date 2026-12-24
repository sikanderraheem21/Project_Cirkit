import "server-only";
import { io } from "next/cache";
import { cookies } from "next/headers";
import { authSecret, decodeSession, SESSION_COOKIE, type Session } from "./session";

/** The signed-in person, or null. Reads cookies, so call it inside a <Suspense> boundary. */
export async function currentSession(): Promise<Session | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  // Checking the expiry reads the clock: keep that out of prerenders (Next's io() rule).
  await io();
  return decodeSession(token, authSecret());
}
