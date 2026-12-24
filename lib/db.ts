import "server-only";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaLibSql } from "@prisma/adapter-libsql";
import { PrismaClient } from "@/lib/generated/prisma/client";

/**
 * Turso (hosted SQLite) when TURSO_DATABASE_URL is set, as on Vercel, which has no disk to keep a
 * database file on. Otherwise the local SQLite file. Same schema and migrations for both.
 */
function createClient() {
  const turso = process.env.TURSO_DATABASE_URL;
  if (turso) {
    return new PrismaClient({
      adapter: new PrismaLibSql({ url: turso, authToken: process.env.TURSO_AUTH_TOKEN }),
    });
  }
  const url = process.env.DATABASE_URL ?? "file:./prisma/dev.db";
  return new PrismaClient({ adapter: new PrismaBetterSqlite3({ url }) });
}

// Reuse one client across hot reloads in development.
const globalForPrisma = globalThis as unknown as { prisma?: ReturnType<typeof createClient> };

export const db = globalForPrisma.prisma ?? createClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;
