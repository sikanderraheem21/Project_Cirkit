import { describe, expect, it } from "vitest";
import { MAX_SOURCE_BYTES } from "@/lib/compile/schema";
import { getStarterProject } from "@/lib/projects";
import { TITLE_MAX } from "@/lib/saved/limits";
import {
  knownParts,
  onlyKnownParts,
  ProjectIdSchema,
  RenameSchema,
  SavedPlanSchema,
  SaveSchema,
} from "@/lib/saved/schema";

const netlist = getStarterProject("thirsty-plant-alarm")!.referenceCircuit!;
const save = { title: "My alarm", base: "thirsty-plant-alarm", netlist, code: "void setup(){}" };

describe("saved projects: what may be saved", () => {
  it("takes a starter project's circuit and code", () => {
    expect(SaveSchema.safeParse(save).success).toBe(true);
    expect(knownParts(netlist)).toBe(true);
  });

  it("trims the name, and refuses an empty or very long one", () => {
    expect(SaveSchema.parse({ ...save, title: "  Fan  " }).title).toBe("Fan");
    expect(SaveSchema.safeParse({ ...save, title: "   " }).success).toBe(false);
    expect(SaveSchema.safeParse({ ...save, title: "a".repeat(TITLE_MAX + 1) }).success).toBe(false);
    expect(RenameSchema.safeParse({ title: "" }).success).toBe(false);
  });

  it("refuses code bigger than the compiler takes", () => {
    const code = "a".repeat(MAX_SOURCE_BYTES + 1);
    expect(SaveSchema.safeParse({ ...save, code }).success).toBe(false);
  });

  it("refuses a base that is not a lab slug", () => {
    for (const base of ["../admin", "Plant Alarm", ""]) {
      expect(SaveSchema.safeParse({ ...save, base }).success).toBe(false);
    }
    expect(SavedPlanSchema.safeParse({ requirements: [] }).success).toBe(false);
  });

  it("refuses a part that is not in the verified library", () => {
    const odd = {
      ...netlist,
      components: [...netlist.components, { id: "x1", part: "mains-socket", props: {} }],
    };
    expect(knownParts(odd)).toBe(false);
  });

  it("opens an old project without a part the library no longer has, or its wires", () => {
    const first = netlist.components[0]!;
    const old = {
      ...netlist,
      components: [
        ...netlist.components,
        { id: "x1", part: "retired-part", x: 0, y: 0, props: {} },
      ],
      wires: [
        ...netlist.wires,
        { from: { c: "x1", pin: "A" }, to: { c: first.id, pin: "B" }, color: "signal" as const },
      ],
    };
    expect(onlyKnownParts(old)).toEqual(netlist);
    expect(onlyKnownParts(netlist)).toBe(netlist);
  });

  it("takes only a real id from the address", () => {
    expect(ProjectIdSchema.safeParse("1").success).toBe(false);
    expect(ProjectIdSchema.safeParse("3f2b8c1e-5d4a-4c6b-9e7f-0a1b2c3d4e5f").success).toBe(true);
  });
});
