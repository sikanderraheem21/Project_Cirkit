import "server-only";
import { db } from "@/lib/db";
import { dummyHash, hashPassword, verifyPassword } from "./password";
import type { SignUp } from "./schema";
import type { SessionRole } from "./session";

export type AuthUser = { id: string; role: SessionRole; name: string };

const isUniqueClash = (e: unknown) =>
  typeof e === "object" && e !== null && "code" in e && e.code === "P2002";

/**
 * A student gets a username and nothing else about them. A volunteer becomes a MENTOR whose
 * profile waits for verification (M7); until then they cannot see students' questions.
 */
export async function createAccount(
  input: SignUp,
): Promise<{ ok: true; user: AuthUser } | { ok: false; reason: "taken" }> {
  const passwordHash = await hashPassword(input.password);
  try {
    if (input.role === "student") {
      const u = await db.user.create({
        data: {
          name: input.username,
          username: input.username,
          passwordHash,
          role: "STUDENT",
          language: input.locale,
        },
      });
      return { ok: true, user: { id: u.id, role: "STUDENT", name: input.username } };
    }
    const u = await db.user.create({
      data: {
        name: input.name,
        email: input.email,
        passwordHash,
        role: "MENTOR",
        language: input.locale,
        mentorProfile: { create: { skills: [], languages: [input.locale] } },
      },
    });
    return { ok: true, user: { id: u.id, role: "MENTOR", name: input.name } };
  } catch (e) {
    if (isUniqueClash(e)) return { ok: false, reason: "taken" };
    throw e;
  }
}

/** A username (students) or an email (volunteers and admins), and the password. Null if either is wrong. */
export async function signIn(login: string, password: string): Promise<AuthUser | null> {
  const user = await db.user.findFirst({
    where: {
      ...(login.includes("@") ? { email: login } : { username: login }),
      deletedAt: null,
      role: { in: ["STUDENT", "MENTOR", "ADMIN"] },
    },
    select: { id: true, role: true, name: true, username: true, passwordHash: true },
  });
  if (!user?.passwordHash) {
    await verifyPassword(password, await dummyHash()); // same time as a wrong password
    return null;
  }
  if (!(await verifyPassword(password, user.passwordHash))) return null;
  const role: SessionRole =
    user.role === "MENTOR" ? "MENTOR" : user.role === "ADMIN" ? "ADMIN" : "STUDENT";
  return { id: user.id, role, name: role === "STUDENT" ? (user.username ?? user.name) : user.name };
}
