import { describe, expect, it } from "vitest";
import { allowAi } from "@/lib/http/request-limits";
import { TestScenarioSchema } from "@/lib/projects/schema";

const from = (ip: string) =>
  new Request("http://localhost/api", { headers: { "x-forwarded-for": ip } });

describe("limits on open routes", () => {
  it("stops one address after 60 AI requests, and everyone after 300", () => {
    const allowed = (ip: string) =>
      Array.from({ length: 61 }, () => allowAi(from(ip))).filter(Boolean).length;
    expect(allowed("10.0.0.1")).toBe(60);
    for (const ip of ["10.0.0.2", "10.0.0.3", "10.0.0.4", "10.0.0.5"]) allowed(ip);
    expect(allowAi(from("10.0.0.6"))).toBe(false);
  });

  it("refuses a test that would simulate for too long", () => {
    const scenario = { name: "dry", inputs: {}, expect: {} };
    expect(TestScenarioSchema.safeParse({ ...scenario, runMs: 3000 }).success).toBe(true);
    expect(TestScenarioSchema.safeParse({ ...scenario, runMs: 1e12 }).success).toBe(false);
  });
});
