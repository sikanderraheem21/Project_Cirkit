import { describe, expect, it } from "vitest";
import { getPart } from "@/lib/parts";
import { filterParts, normalise, type PartCardData } from "@/lib/parts/search";
import { currentVerdict, formatOhms, ledCurrentMa, rangeFor } from "@/lib/parts/try-it";

const card = (over: Partial<PartCardData>): PartCardData => ({
  slug: "x",
  category: "sensors",
  name: "",
  job: "",
  searchText: "",
  image: "/parts/x.svg",
  level: "beginner",
  flagged: false,
  salvageable: false,
  ...over,
});

const CARDS = [
  card({
    slug: "led-red",
    category: "outputs",
    name: "Red LED",
    job: "A small light",
    searchText: "Red LED",
  }),
  card({
    slug: "ldr",
    category: "sensors",
    name: "روشنی کا سینسر",
    job: "",
    searchText: "Light sensor (LDR) Senses how bright",
  }),
  card({
    slug: "soil-moisture-capacitive",
    category: "sensors",
    name: "Soil moisture sensor",
    job: "Wet or dry",
  }),
];

describe("filterParts", () => {
  it("returns everything for an empty query and 'all'", () => {
    expect(filterParts(CARDS, { query: "  ", category: "all" })).toHaveLength(3);
  });

  it("filters by category", () => {
    expect(filterParts(CARDS, { query: "", category: "outputs" }).map((c) => c.slug)).toEqual([
      "led-red",
    ]);
  });

  it("matches every word, in any order, ignoring case", () => {
    expect(
      filterParts(CARDS, { query: "SENSOR soil", category: "all" }).map((c) => c.slug),
    ).toEqual(["soil-moisture-capacitive"]);
  });

  it("lets Urdu users search in English too", () => {
    expect(
      filterParts(CARDS, { query: "light sensor", category: "all" }).map((c) => c.slug),
    ).toEqual(["ldr"]);
  });

  it("matches Urdu text", () => {
    expect(filterParts(CARDS, { query: "روشنی", category: "all" }).map((c) => c.slug)).toEqual([
      "ldr",
    ]);
  });

  it("combines query and category", () => {
    expect(filterParts(CARDS, { query: "light", category: "outputs" }).map((c) => c.slug)).toEqual([
      "led-red",
    ]);
  });

  it("strips accents", () => {
    expect(normalise("  Résistor ")).toBe("resistor");
  });
});

describe("try it live models", () => {
  it("puts soil readings into wet and dry", () => {
    const soil = getPart("soil-moisture-capacitive")!.tryIt;
    if (soil?.kind !== "analog") throw new Error("expected analog");
    expect(rangeFor(soil, 350).label.en).toMatch(/^Wet/);
    expect(rangeFor(soil, 520).label.en).toMatch(/^Wet/); // threshold is "> 520" in the code
    expect(rangeFor(soil, 521).label.en).toMatch(/^Dry/);
    expect(rangeFor(soil, 9999).label.en).toMatch(/^Dry/);
  });

  it("calculates LED current through a resistor on 5 V", () => {
    expect(ledCurrentMa(220)).toBeCloseTo(13.6, 1);
    expect(ledCurrentMa(47)).toBeCloseTo(63.8, 1);
    expect(ledCurrentMa(0)).toBe(Infinity);
  });

  it("follows the safety thresholds: warn above 20 mA, block above 40 mA", () => {
    expect(currentVerdict(13.6)).toBe("safe");
    expect(currentVerdict(20)).toBe("safe");
    expect(currentVerdict(30)).toBe("warn");
    expect(currentVerdict(40)).toBe("warn");
    expect(currentVerdict(63.8)).toBe("block");
    expect(currentVerdict(0.3)).toBe("too-dim");
  });

  it("formats resistor values", () => {
    expect(formatOhms(220)).toBe("220 Ω");
    expect(formatOhms(1000)).toBe("1 kΩ");
    expect(formatOhms(10000)).toBe("10 kΩ");
    expect(formatOhms(4700)).toBe("4.7 kΩ");
  });
});
