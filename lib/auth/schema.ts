import { z } from "zod";
import { redactContacts } from "@/lib/moderation/redact";

/**
 * Sign-in inputs (M6: students and volunteer mentors only). Students choose a made-up username,
 * never an email or phone: most do not have email, and a phone is often a parent's.
 */

/** Lowercase letters, digits, dot and underscore; starts with a letter. */
export const UsernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, { message: "short" })
  .max(20, { message: "long" })
  .regex(/^[a-z][a-z0-9._]*$/, { message: "chars" })
  // Not a way to be contacted: no phone numbers, emails, links or handles hidden in it.
  .refine((u) => !redactContacts(u).redacted && !/\d{6,}/.test(u), { message: "contact" });

/** bcrypt-style cap: very long inputs only cost CPU. */
const MAX_PASSWORD = 72;
export const StudentPasswordSchema = z
  .string()
  .min(6, { message: "short" })
  .max(MAX_PASSWORD, { message: "long" });
export const VolunteerPasswordSchema = z
  .string()
  .min(8, { message: "short" })
  .max(MAX_PASSWORD, { message: "long" });

const Locale = z.enum(["en", "ur"]);

export const StudentSignUpSchema = z.object({
  role: z.literal("student"),
  username: UsernameSchema,
  password: StudentPasswordSchema,
  locale: Locale,
});

export const VolunteerSignUpSchema = z.object({
  role: z.literal("volunteer"),
  name: z.string().trim().min(2, { message: "short" }).max(60, { message: "long" }),
  // Trim first: a pasted address often carries a space, which the email check would refuse.
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(120, { message: "long" })
    .pipe(z.email({ message: "email" })),
  password: VolunteerPasswordSchema,
  locale: Locale,
});

export const SignUpSchema = z.discriminatedUnion("role", [
  StudentSignUpSchema,
  VolunteerSignUpSchema,
]);
export type SignUp = z.infer<typeof SignUpSchema>;

/** A student signs in with their username, a volunteer with their email. */
export const SignInSchema = z.object({
  login: z.string().trim().toLowerCase().min(1).max(120),
  password: z.string().min(1).max(MAX_PASSWORD),
});
export type SignIn = z.infer<typeof SignInSchema>;
