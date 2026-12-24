/**
 * Makes (or resets) an admin account. Admins verify volunteers and read reports, so they are never
 * made by sign-up (M7).
 *
 *   ADMIN_PASSWORD='a long password' pnpm admin:create admin@example.org "Admin Name"
 *
 * The password comes from ADMIN_PASSWORD (so it is not typed into the command line itself).
 */
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaLibSql } from "@prisma/adapter-libsql";
import { existsSync } from "node:fs";
import { PrismaClient } from "../lib/generated/prisma/client";
import { hashPassword } from "../lib/auth/password";

if (existsSync(".env")) process.loadEnvFile(".env");

async function main() {
  const [email, ...nameParts] = process.argv.slice(2);
  const name = nameParts.join(" ").trim() || "Admin";
  const password = process.env.ADMIN_PASSWORD ?? "";
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Usage: ADMIN_PASSWORD=... pnpm admin:create <email> "<name>"');
  }
  if (password.length < 12) throw new Error("ADMIN_PASSWORD must be at least 12 characters.");

  // Not lib/db: that module is marked server-only for the Next.js app. Same choice as lib/db:
  // Turso when TURSO_DATABASE_URL is set (the deployed app), else the local SQLite file.
  const turso = process.env.TURSO_DATABASE_URL;
  const db = new PrismaClient({
    adapter: turso
      ? new PrismaLibSql({ url: turso, authToken: process.env.TURSO_AUTH_TOKEN })
      : new PrismaBetterSqlite3({ url: process.env.DATABASE_URL ?? "file:./prisma/dev.db" }),
  });
  const passwordHash = await hashPassword(password);
  const address = email.toLowerCase();
  const existing = await db.user.findUnique({ where: { email: address } });
  if (existing && existing.role !== "ADMIN") {
    throw new Error(`${address} already belongs to a ${existing.role.toLowerCase()} account.`);
  }
  await db.user.upsert({
    where: { email: address },
    create: { email: address, name, passwordHash, role: "ADMIN" },
    update: { name, passwordHash, deletedAt: null },
  });
  await db.$disconnect();
  console.log(`Admin ready: ${address}. Sign in at /sign-in as a volunteer (email and password).`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
