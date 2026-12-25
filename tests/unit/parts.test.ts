import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { getPart, nextPart, PARTS } from "@/lib/parts";
import { PART_CATEGORIES } from "@/lib/parts/schema";
import { STARTER_PROJECTS } from "@/lib/projects";

describe("parts library", () => {
  it("has about 15 verified parts with unique slugs", () => {
    expect(PARTS.length).toBeGreaterThanOrEqual(15);
    expect(new Set(PARTS.map((p) => p.slug)).size).toBe(PARTS.length);
  });

  it("has every part's image in public/", () => {
    for (const p of PARTS) {
      expect(existsSync(join(process.cwd(), "public", p.image)), p.image).toBe(true);
    }
  });

  it("covers every category", () => {
    for (const c of PART_CATEGORIES) {
      expect(
        PARTS.some((p) => p.category === c),
        c,
      ).toBe(true);
    }
  });

  it("gives every part an Urdu name and job", () => {
    for (const p of PARTS) {
      expect(p.name.ur, `${p.slug} name`).toBeTruthy();
      expect(p.job.ur, `${p.slug} job`).toBeTruthy();
    }
  });

  it("has unique pin ids within each part", () => {
    for (const p of PARTS) {
      expect(new Set(p.pins.map((pin) => pin.id)).size, p.slug).toBe(p.pins.length);
    }
  });

  it("keeps analog try-it ranges inside the slider and covering its top", () => {
    for (const p of PARTS) {
      if (p.tryIt?.kind !== "analog") continue;
      const { min, max, initial, ranges } = p.tryIt;
      expect(initial, p.slug).toBeGreaterThanOrEqual(min);
      expect(initial, p.slug).toBeLessThanOrEqual(max);
      expect(Math.max(...ranges.map((r) => r.max)), p.slug).toBe(max);
    }
  });

  it("flags the relay module for adult approval", () => {
    expect(getPart("relay-module")?.flagged).toBe(true);
  });

  it("wraps 'next part' around to the start", () => {
    const last = PARTS[PARTS.length - 1]!;
    expect(nextPart(last.slug).slug).toBe(PARTS[0]!.slug);
  });
});

describe("starter projects", () => {
  it("has the 7 starter projects", () => {
    expect(STARTER_PROJECTS.map((p) => p.slug)).toEqual([
      "thirsty-plant-alarm",
      "water-tank-overflow-alarm",
      "rain-flood-alert",
      "solar-battery-meter",
      "automatic-night-light",
      "door-alarm",
      "hot-day-fan",
    ]);
  });

  it("only uses verified parts", () => {
    for (const project of STARTER_PROJECTS) {
      for (const slug of project.partSlugs) {
        expect(getPart(slug), `${project.slug} → ${slug}`).toBeDefined();
      }
    }
  });

  it("wires the Thirsty Plant Alarm reference circuit to real pins", () => {
    const project = STARTER_PROJECTS.find((p) => p.slug === "thirsty-plant-alarm")!;
    const circuit = project.referenceCircuit!;
    const partOf = new Map(circuit.components.map((c) => [c.id, c.part]));
    partOf.set("uno", "arduino-uno");

    for (const wire of circuit.wires) {
      for (const end of [wire.from, wire.to]) {
        const part = getPart(partOf.get(end.c) ?? "");
        expect(part, `component ${end.c}`).toBeDefined();
        expect(
          part!.pins.some((pin) => pin.id === end.pin),
          `${end.c}.${end.pin}`,
        ).toBe(true);
      }
    }
  });

  it("has the wet and dry test scenarios for the reference project", () => {
    const project = STARTER_PROJECTS.find((p) => p.slug === "thirsty-plant-alarm")!;
    expect(project.testScenarios.map((s) => s.name)).toEqual(["Wet soil", "Dry soil"]);
    expect(project.referenceCode).toContain("const int LED = 8;");
  });
});
