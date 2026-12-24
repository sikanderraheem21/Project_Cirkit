import "server-only";
import { cookies } from "next/headers";
import { authSecret, decodeSession, SESSION_COOKIE, type Session } from "./session";

/** The signed-in person, or null. Reads cookies, so call it inside a <Suspense> boundary. */
export async function currentSession(): Promise<Session | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return token ? decodeSession(token, authSecret()) : null;
}
