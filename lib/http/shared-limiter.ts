import "server-only";
import { createHmac } from "node:crypto";
import { createLimiter } from "@/lib/auth/rate-limit";
import { authSecret } from "@/lib/auth/session";
import { db } from "@/lib/db";

/**
 * A fixed-window limit counted in the database, so every server instance shares one count and a
 * deploy does not reset it. Each instance also counts in memory: that refuses a flood without asking
 * the database, and is the limit that remains when the database is slow or down.
 */

const DB_TIMEOUT_MS = 2000;

export type SharedLimiter = { hit(key: string): Promise<boolean> };

export function createSharedLimiter(name: string, max: number, windowMs: number): SharedLimiter {
  const local = createLimiter(max, windowMs);
  return {
    async hit(key) {
      if (!local.hit(key)) return false;
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const late = new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error("timed out")), DB_TIMEOUT_MS);
        });
        return (await Promise.race([countHit(`${name}|${key}`, windowMs), late])) <= max;
      } catch (error) {
        console.error("[limits] using memory:", error instanceof Error ? error.message : error);
        return true; // the memory count above allowed it
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

/** Adds one and returns the count in this window. One statement, so parallel requests all count. */
async function countHit(key: string, windowMs: number): Promise<number> {
  const id = createHmac("sha256", authSecret()).update(key).digest("base64url");
  const now = Date.now();
  const rows = await db.$queryRaw<{ count: number | bigint }[]>`
    INSERT INTO "RateLimit" ("key", "count", "resetAt") VALUES (${id}, 1, ${now + windowMs})
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN "resetAt" <= ${now} THEN 1 ELSE "count" + 1 END,
      "resetAt" = CASE WHEN "resetAt" <= ${now} THEN excluded."resetAt" ELSE "resetAt" END
    RETURNING "count"`;
  const count = Number(rows[0]?.count);
  if (!Number.isFinite(count)) throw new Error("no count returned");
  // Now and then a new window also clears the finished ones, so the table stays small.
  if (count === 1 && Math.random() < 0.05) {
    await db.$executeRaw`DELETE FROM "RateLimit" WHERE "resetAt" <= ${now}`;
  }
  return count;
}
