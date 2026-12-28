import { createAccount } from "@/lib/auth/accounts";
import { fieldErrors, MAX_AUTH_BODY, reply, sameOrigin, signedIn } from "@/lib/auth/http";
import { SignUpSchema } from "@/lib/auth/schema";
import { readJson } from "@/lib/http/read-limited";
import { allowSignUp } from "@/lib/http/request-limits";

/** POST { role: "student", username, password, locale } | { role: "volunteer", name, email, password, locale }. */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return reply({ ok: false, reason: "origin" }, 403);
  const read = await readJson(request, MAX_AUTH_BODY);
  if (!read.ok)
    return reply({ ok: false, reason: "invalid" }, read.reason === "tooBig" ? 413 : 400);

  const parsed = SignUpSchema.safeParse(read.body);
  if (!parsed.success) {
    return reply({ ok: false, reason: "invalid", fields: fieldErrors(parsed.error) }, 400);
  }
  if (!(await allowSignUp(request))) return reply({ ok: false, reason: "tooMany" }, 429);
  const created = await createAccount(parsed.data);
  if (!created.ok) {
    const field = parsed.data.role === "student" ? "username" : "email";
    return reply({ ok: false, reason: "taken", fields: { [field]: "taken" } }, 409);
  }
  return signedIn(created.user, 201);
}
