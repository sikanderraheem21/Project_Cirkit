import { connection } from "next/server";
import { db } from "@/lib/db";
import { withDeadline } from "@/lib/http/deadline";

const DB_TIMEOUT_MS = 3000;

/** GET → 200 { ok: true } when the app and its database answer, else 503. For an uptime monitor. */
export async function GET() {
  // Without this the local database answers during the build and the reply is frozen
  // (Next docs, connection(): "Synchronous database drivers", read 2026-12-28).
  await connection();
  const headers = { "cache-control": "no-store" };
  try {
    await withDeadline(db.$queryRaw`SELECT 1`, DB_TIMEOUT_MS);
    return Response.json({ ok: true }, { headers });
  } catch (error) {
    console.error("[health] database:", error instanceof Error ? error.message : error);
    return Response.json({ ok: false }, { status: 503, headers });
  }
}
