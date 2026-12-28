import { afterEach, describe, expect, it, vi } from "vitest";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { withDeadline } from "@/lib/http/deadline";

const query = vi.hoisted(() => vi.fn());
vi.mock("@/lib/db", () => ({ db: { $queryRaw: query } }));
vi.mock("next/server", () => ({ connection: async () => {} }));

describe("search engines", () => {
  it("lists every page once per language and none that robots.txt closes", () => {
    const urls = sitemap().map((e) => new URL(e.url).pathname);
    expect(urls).toContain("/en/library/arduino-uno");
    expect(urls).toContain("/ur/workspace/thirsty-plant-alarm");
    expect(new Set(urls).size).toBe(urls.length);
    const closed = [robots().rules].flat().flatMap((r) => r.disallow ?? []);
    expect(closed).toContain("/ur/admin");
    expect(urls.filter((u) => closed.some((c) => u.startsWith(c)))).toEqual([]);
  });
});

describe("health check", () => {
  afterEach(() => vi.restoreAllMocks());

  it("answers 200 when the database does, and 503 without saying why when it does not", async () => {
    const { GET } = await import("@/app/api/health/route");
    query.mockResolvedValueOnce([{ 1: 1 }]);
    expect((await GET()).status).toBe(200);

    vi.spyOn(console, "error").mockImplementation(() => {});
    query.mockRejectedValueOnce(new Error("libsql://secret-host refused"));
    const down = await GET();
    expect(down.status).toBe(503);
    expect(await down.json()).toEqual({ ok: false });
  });

  it("stops waiting for something that never answers", async () => {
    await expect(withDeadline(new Promise(() => {}), 10)).rejects.toThrow("timed out");
    await expect(withDeadline(Promise.resolve("yes"), 1000)).resolves.toBe("yes");
  });
});
