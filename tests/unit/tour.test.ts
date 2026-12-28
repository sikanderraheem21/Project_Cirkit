import { describe, expect, it } from "vitest";
import en from "@/messages/en.json";
import ur from "@/messages/ur.json";
import { pictureBox, pictureSvg, PICTURE_WIDTH } from "@/lib/workspace/picture";
import { BENCH_TOUR, LAB_TOUR, tourKey, tourSteps } from "@/lib/workspace/tour";

describe("the lab's welcome tour", () => {
  it("has words for every step, in both languages", () => {
    for (const [name, steps] of [
      ["bench", BENCH_TOUR],
      ["lab", LAB_TOUR],
    ] as const) {
      for (const step of steps) {
        expect(en.tour[name], `${name}.${step.id}`).toHaveProperty(step.id);
        expect(ur.tour[name], `${name}.${step.id}`).toHaveProperty(step.id);
      }
      // No words without a step either.
      expect(Object.keys(en.tour[name]).sort()).toEqual(steps.map((s) => s.id).sort());
    }
  });

  it("starts with a hello and ends with a finish that point at nothing", () => {
    for (const steps of [BENCH_TOUR, LAB_TOUR]) {
      expect(steps[0]).toEqual({ id: "hello", target: null });
      expect(steps.at(-1)).toEqual({ id: "finish", target: null });
    }
  });

  it("asks the student to close the switch only on the first-circuit bench", () => {
    expect(BENCH_TOUR.filter((s) => s.until).map((s) => s.id)).toEqual(["switch"]);
    expect(LAB_TOUR.some((s) => s.until)).toBe(false);
    // The bench has no Run button and no code.
    expect(BENCH_TOUR.some((s) => s.target === "run" || s.target === "side")).toBe(false);
  });

  it("remembers each tour on its own", () => {
    expect(tourSteps(true)).toBe(BENCH_TOUR);
    expect(tourSteps(false)).toBe(LAB_TOUR);
    expect(tourKey(true)).not.toBe(tourKey(false));
  });
});

describe("the saved picture", () => {
  const colors = { bg: "black", panel: "black", ink: "white", muted: "silver", accent: "lime" };
  const text = {
    title: "Tom & <Jerry>",
    sections: [
      { heading: "What you need", lines: ["1 × AA cell", "1 × Torch bulb"] },
      { heading: "How to wire it", lines: ["1. Join AA cell (+) to Switch (1)"] },
    ],
    footer: "Made in the Cirkit lab",
    rtl: false,
  };

  it("holds the diagram, the title and one line per part", () => {
    const { svg, width, height } = pictureSvg('<svg id="d"/>', 2, text, colors);
    expect(width).toBe(PICTURE_WIDTH);
    expect(svg).toContain('<svg id="d"/>');
    expect(svg).toContain("1 × Torch bulb");
    expect(svg).toContain("1. Join AA cell (+) to Switch (1)");
    // The parts come before the wiring steps.
    expect(svg.indexOf("What you need")).toBeLessThan(svg.indexOf("How to wire it"));
    expect(svg).toContain(`height="${height}"`);
  });

  it("escapes a title, so it cannot break the picture", () => {
    const { svg } = pictureSvg("", 2, text, colors);
    expect(svg).toContain("Tom &amp; &lt;Jerry&gt;");
    expect(svg).not.toContain("<Jerry>");
  });

  it("grows with the parts list, and keeps a very tall drawing on the page", () => {
    const short = pictureSvg("", 2, text, colors).height;
    const more = [{ heading: "What you need", lines: ["1 × AA cell", "1 × Fuse", "1 × Switch"] }];
    const long = pictureSvg(
      "",
      2,
      { ...text, sections: [...text.sections, ...more] },
      colors,
    ).height;
    expect(long).toBeGreaterThan(short);
    expect(pictureBox(0.01).h).toBeLessThanOrEqual(900);
    expect(pictureBox(2).h).toBe(pictureBox(2).w / 2);
  });

  it("starts Urdu words at the right edge", () => {
    const { svg } = pictureSvg("", 2, { ...text, rtl: true }, colors);
    expect(svg).toContain('direction="rtl"');
    expect(svg).toContain(`x="${PICTURE_WIDTH - 48}"`);
  });
});
