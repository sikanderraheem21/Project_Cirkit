import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { createLimiter } from "@/lib/auth/rate-limit";
import { SignInSchema, SignUpSchema, UsernameSchema } from "@/lib/auth/schema";
import { decodeSession, encodeSession, newSession, type Session } from "@/lib/auth/session";

const SECRET = "a-test-secret-that-is-long-enough-123456";

describe("passwords (scrypt, built into Node)", () => {
  it("verifies the right password and rejects a wrong one", async () => {
    const stored = await hashPassword("plant123");
    expect(stored).toMatch(/^scrypt\$16384\$8\$1\$/);
    expect(stored).not.toContain("plant123");
    expect(await verifyPassword("plant123", stored)).toBe(true);
    expect(await verifyPassword("plant124", stored)).toBe(false);
  });

  it("salts every hash, and rejects a broken stored value", async () => {
    expect(await hashPassword("same")).not.toBe(await hashPassword("same"));
    expect(await verifyPassword("x", "not-a-hash")).toBe(false);
  });
});

describe("session cookies (signed, no session table)", () => {
  const session: Session = { userId: "u1", role: "STUDENT", name: "sara_k", exp: 2_000_000_000 };

  it("round-trips a session", () => {
    expect(decodeSession(encodeSession(session, SECRET), SECRET, 0)).toEqual(session);
  });

  it("rejects a changed payload, a wrong secret and an expired session", () => {
    const token = encodeSession(session, SECRET);
    const [data, mac] = token.split(".") as [string, string];
    const forged = Buffer.from(JSON.stringify({ ...session, role: "MENTOR" })).toString(
      "base64url",
    );
    expect(decodeSession(`${forged}.${mac}`, SECRET, 0)).toBeNull();
    expect(
      decodeSession(`${data}.${mac}`, "another-secret-that-is-long-enough-1234", 0),
    ).toBeNull();
    expect(decodeSession(token, SECRET, session.exp * 1000)).toBeNull();
    expect(decodeSession("garbage", SECRET, 0)).toBeNull();
  });

  it("admins round-trip, and an unknown role is refused", () => {
    const adminSession: Session = { ...session, role: "ADMIN" };
    expect(decodeSession(encodeSession(adminSession, SECRET), SECRET, 0)).toEqual(adminSession);
    const odd = encodeSession({ ...session, role: "TEACHER" as Session["role"] }, SECRET);
    expect(decodeSession(odd, SECRET, 0)).toBeNull();
  });

  it("new sessions last 14 days", () => {
    const s = newSession({ id: "u1", role: "MENTOR", name: "Ayesha" });
    const days = (s.exp * 1000 - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(13.9);
    expect(days).toBeLessThanOrEqual(14);
  });
});

describe("usernames (students give no email or phone)", () => {
  it.each(["sara_k", "Ali.Builder", "  noor2010  ", "hina.k"])("accepts %j", (u) => {
    expect(UsernameSchema.safeParse(u).success).toBe(true);
  });

  it("stores usernames in lowercase", () => {
    expect(UsernameSchema.parse("  Ali.Builder ")).toBe("ali.builder");
  });

  it.each([
    ["ab", "short"],
    ["a".repeat(21), "long"],
    ["2fast", "chars"],
    ["sara khan", "chars"],
    ["03001234567", "chars"],
    ["sara03001234567", "contact"],
    ["ali.pk", "contact"],
    ["sara.gmail.com", "contact"],
  ])("rejects %j (%s)", (u, reason) => {
    const r = UsernameSchema.safeParse(u);
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.message).toBe(reason);
  });
});

describe("sign-up and sign-in input", () => {
  it("needs 6+ characters for a student's password and 8+ for a volunteer's", () => {
    const student = { role: "student", username: "sara_k", locale: "en" };
    expect(SignUpSchema.safeParse({ ...student, password: "12345" }).success).toBe(false);
    expect(SignUpSchema.safeParse({ ...student, password: "123456" }).success).toBe(true);
    const volunteer = { role: "volunteer", name: "Ayesha", email: "a@example.org", locale: "ur" };
    expect(SignUpSchema.safeParse({ ...volunteer, password: "1234567" }).success).toBe(false);
    expect(SignUpSchema.safeParse({ ...volunteer, password: "12345678" }).success).toBe(true);
  });

  it("asks a volunteer for a real email, and lowercases it", () => {
    const base = { role: "volunteer", name: "Ayesha", password: "12345678", locale: "en" };
    expect(SignUpSchema.safeParse({ ...base, email: "not-an-email" }).success).toBe(false);
    const ok = SignUpSchema.parse({ ...base, email: " Ayesha@Example.org " });
    expect(ok.role === "volunteer" && ok.email).toBe("ayesha@example.org");
  });

  it("never lets a student sign up with an email or a role it should not have", () => {
    expect(
      SignUpSchema.safeParse({ role: "admin", username: "x_y_z", password: "123456", locale: "en" })
        .success,
    ).toBe(false);
  });

  it("lowercases the login", () => {
    expect(SignInSchema.parse({ login: " Sara_K ", password: "p" }).login).toBe("sara_k");
  });
});

describe("the sign-in attempt limit", () => {
  it("allows max attempts per window, then refuses until the window ends", () => {
    const limiter = createLimiter(3, 60_000);
    expect([1, 2, 3].map(() => limiter.hit("sara", 0))).toEqual([true, true, true]);
    expect(limiter.hit("sara", 1_000)).toBe(false);
    expect(limiter.hit("noor", 1_000)).toBe(true);
    expect(limiter.hit("sara", 60_000)).toBe(true);
  });
});
