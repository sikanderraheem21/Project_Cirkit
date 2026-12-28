import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { NetlistSchema } from "@/lib/netlist/schema";
import { TestScenarioSchema } from "@/lib/projects/schema";

// A real SQLite file with the real migration. A fresh import is a second server on the same database.
const dir = mkdtempSync(path.join(tmpdir(), "cirkit-limits-"));

async function server() {
  vi.resetModules();
  const { db } = await import("@/lib/db");
  const limits = await import("@/lib/http/request-limits");
  const { createSharedLimiter } = await import("@/lib/http/shared-limiter");
  return { db, ...limits, createSharedLimiter };
}

beforeAll(async () => {
  vi.stubEnv("NODE_ENV", "production"); // lib/db then keeps no client on globalThis
  vi.stubEnv("AUTH_SECRET", "a-test-value-that-is-long-enough-1234");
  vi.stubEnv("TURSO_DATABASE_URL", "");
  vi.stubEnv("DATABASE_URL", `file:${path.join(dir, "test.db")}`);
  const { db } = await server();
  const sql = readFileSync("prisma/migrations/20261228140000_rate_limit/migration.sql", "utf8");
  for (const statement of sql.split(";").filter((s) => s.trim())) {
    await db.$executeRawUnsafe(statement);
  }
});
afterAll(() => {
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});

const from = (ip: string) =>
  new Request("http://localhost/api", { headers: { "x-forwarded-for": ip } });

describe("limits on open routes", () => {
  it("counts together across servers, and stores no address", async () => {
    const [a, b] = [await server(), await server()];
    const one = a.createSharedLimiter("t", 3, 60_000);
    const two = b.createSharedLimiter("t", 3, 60_000);
    expect(await Promise.all([one.hit("9.9.9.9"), two.hit("9.9.9.9"), one.hit("9.9.9.9")])).toEqual(
      [true, true, true],
    );
    expect(await two.hit("9.9.9.9")).toBe(false);
    expect(await two.hit("8.8.8.8")).toBe(true);
    const rows = await a.db.$queryRaw<{ key: string }[]>`SELECT "key" FROM "RateLimit"`;
    expect(JSON.stringify(rows.map((r) => r.key))).not.toContain("9.9.9.9");
  });

  it("starts again when the window ends", async () => {
    const { createSharedLimiter } = await server();
    const limiter = createSharedLimiter("short", 1, 40);
    expect(await limiter.hit("x")).toBe(true);
    expect(await limiter.hit("x")).toBe(false);
    await new Promise((r) => setTimeout(r, 60));
    expect(await limiter.hit("x")).toBe(true);
  });

  it("still limits, in memory, when the database fails", async () => {
    const { db, createSharedLimiter } = await server();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(db, "$queryRaw").mockRejectedValue(new Error("down"));
    const limiter = createSharedLimiter("down", 2, 60_000);
    expect([await limiter.hit("x"), await limiter.hit("x"), await limiter.hit("x")]).toEqual([
      true,
      true,
      false,
    ]);
    log.mockRestore();
  });

  it("stops one address after 60 AI requests, and everyone after 300", async () => {
    const { allowAi } = await server();
    const allowed = async (ip: string) => {
      let n = 0;
      for (let i = 0; i < 61; i++) if (await allowAi(from(ip))) n++;
      return n;
    };
    expect(await allowed("10.0.0.1")).toBe(60);
    for (const ip of ["10.0.0.2", "10.0.0.3", "10.0.0.4", "10.0.0.5"]) await allowed(ip);
    expect(await allowAi(from("10.0.0.6"))).toBe(false);
  });
});

describe("limits on signed-in routes", () => {
  it("stops one account's flood before asking the database who it is", async () => {
    vi.resetModules();
    let userId = "a";
    const actorFor = vi.fn(async () => ({ id: userId, role: "STUDENT", name: "x" }));
    vi.doMock("@/lib/auth/current", () => ({ currentSession: async () => ({ userId }) }));
    vi.doMock("@/lib/mentor/threads", () => ({ actorFor }));
    const { requireActor } = await import("@/lib/mentor/http");
    const ask = async () => {
      const actor = await requireActor(from("1.1.1.1"), ["STUDENT"]);
      return actor instanceof Response ? actor.status : 200;
    };
    for (let i = 0; i < 600; i++) expect(await ask()).toBe(200);
    expect(await ask()).toBe(429);
    expect(actorFor).toHaveBeenCalledTimes(600);
    userId = "b"; // another account on the same address is not affected
    expect(await ask()).toBe(200);
    vi.doUnmock("@/lib/auth/current");
    vi.doUnmock("@/lib/mentor/threads");
  });
});

describe("limits on what a request can carry", () => {
  it("refuses a test that would simulate for too long", () => {
    const scenario = { name: "dry", inputs: {}, expect: {} };
    expect(TestScenarioSchema.safeParse({ ...scenario, runMs: 3000 }).success).toBe(true);
    expect(TestScenarioSchema.safeParse({ ...scenario, runMs: 1e12 }).success).toBe(false);
  });

  it("refuses an oversized circuit", () => {
    const circuit = (n: number) => ({
      board: "arduino-uno",
      components: Array.from({ length: n }, (_, i) => ({ id: `led${i}`, part: "led-red" })),
      wires: [],
    });
    expect(NetlistSchema.safeParse(circuit(30)).success).toBe(true);
    expect(NetlistSchema.safeParse(circuit(1000)).success).toBe(false);
  });
});
