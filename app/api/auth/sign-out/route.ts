import { reply, sameOrigin, signedOut } from "@/lib/auth/http";

/** POST: clears the session cookie. */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return reply({ ok: false, reason: "origin" }, 403);
  return signedOut();
}
