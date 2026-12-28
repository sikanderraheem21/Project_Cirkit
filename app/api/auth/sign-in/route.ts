import { signIn } from "@/lib/auth/accounts";
import { clientIp, MAX_AUTH_BODY, reply, sameOrigin, signedIn } from "@/lib/auth/http";
import { SignInSchema } from "@/lib/auth/schema";
import { readJson } from "@/lib/http/read-limited";
import { createSharedLimiter } from "@/lib/http/shared-limiter";

/** 10 tries per name and address every 15 minutes. */
const limiter = createSharedLimiter("sign-in", 10, 15 * 60 * 1000);
/** And 100 per address over all names, so one password cannot be tried on many accounts. */
const addressLimiter = createSharedLimiter("sign-in-address", 100, 15 * 60 * 1000);

/** POST { login (username or email), password }. */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return reply({ ok: false, reason: "origin" }, 403);
  const read = await readJson(request, MAX_AUTH_BODY);
  if (!read.ok)
    return reply({ ok: false, reason: "invalid" }, read.reason === "tooBig" ? 413 : 400);

  const parsed = SignInSchema.safeParse(read.body);
  if (!parsed.success) return reply({ ok: false, reason: "invalid" }, 400);
  const { login, password } = parsed.data;

  const ip = clientIp(request);
  if (!(await addressLimiter.hit(ip)) || !(await limiter.hit(`${ip}|${login}`))) {
    return reply({ ok: false, reason: "tooMany" }, 429);
  }
  const user = await signIn(login, password);
  // One answer for an unknown name and a wrong password, so names cannot be discovered.
  if (!user) return reply({ ok: false, reason: "wrong" }, 401);
  return signedIn(user);
}
