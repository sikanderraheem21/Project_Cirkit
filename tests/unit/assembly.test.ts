import { BufferGeometry, CatmullRomCurve3, Group, Object3D, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { Assembly, type PartHandle, type WireHandle } from "@/lib/canvas3d/assembly";
import type { Buddy } from "@/lib/canvas3d/buddy";
import type { Fx } from "@/lib/canvas3d/fx";

/** A buddy and effects that only remember what they were asked to do. */
function crew() {
  const asked = { drives: 0, visits: [] as Vector3[], rings: 0, sparks: 0 };
  const buddy = {
    at: new Vector3(-100, 100, 0),
    drive: () => asked.drives++,
    visit: (at: Vector3) => asked.visits.push(at.clone()),
  } as unknown as Buddy;
  const fx = {
    tip: () => {},
    ring: () => asked.rings++,
    spark: () => asked.sparks++,
  } as unknown as Fx;
  return { assembly: new Assembly(buddy, fx), asked };
}

const part = (x: number): PartHandle => ({
  group: new Group(),
  at: new Vector3(x, 0, 40),
  w: 20,
  h: 30,
  d: 10,
});
const wire = (): WireHandle => ({
  curve: new CatmullRomCurve3([
    new Vector3(0, 5, 0),
    new Vector3(50, 30, 0),
    new Vector3(100, 5, 0),
  ]),
  geometry: new BufferGeometry(),
  plugs: [new Object3D(), new Object3D()],
});

/** Draw pictures 16 ms apart until the work is done. Answers how many it took. */
function run(assembly: Assembly, from = 1000) {
  let frames = 0;
  while (assembly.busy && frames < 2000) assembly.tick(from + ++frames * 16, true);
  return frames;
}

describe("the buddy's building jobs", () => {
  it("hides a new part until the buddy brings it, then stands it in its place", () => {
    const { assembly, asked } = crew();
    const led = part(200);
    assembly.add("part", "led1");
    assembly.setPart("led1", led);
    expect(led.group.visible).toBe(false);

    assembly.tick(1000, true);
    assembly.tick(1016, true);
    expect(led.group.visible).toBe(true); // in the beam, on its way
    expect(led.group.position.equals(led.at)).toBe(false);

    run(assembly);
    expect(led.group.position.equals(led.at)).toBe(true);
    expect(led.group.scale.x).toBe(1);
    expect(asked.rings).toBe(1);
    // It stays to show what it made: the middle of the part's top.
    expect(asked.visits.at(-1)).toEqual(new Vector3(210, 30, 45));
  });

  it("lays a wire from its first plug to its second", () => {
    const { assembly, asked } = crew();
    const jumper = wire();
    assembly.add("wire", "uno.D13>r1.1");
    assembly.setWire("uno.D13>r1.1", jumper);
    expect(jumper.plugs.map((p) => p.visible)).toEqual([false, false]);

    run(assembly);
    expect(jumper.plugs.map((p) => p.visible)).toEqual([true, true]);
    expect(asked.sparks).toBe(2);
    expect(asked.visits.at(-1)?.x).toBeCloseTo(100);
  });

  it("does the jobs in the order they came, and hurries when more are waiting", () => {
    const alone = crew();
    alone.assembly.add("part", "a");
    alone.assembly.setPart("a", part(200));
    const slow = run(alone.assembly);

    const queue = crew();
    const parts = ["a", "b", "c", "d"].map((id) => {
      queue.assembly.add("part", id);
      const handle = part(200);
      queue.assembly.setPart(id, handle);
      return handle;
    });
    queue.assembly.tick(1000, true);
    queue.assembly.tick(1016, true);
    expect(parts.map((p) => p.group.visible)).toEqual([true, false, false, false]);
    expect(run(queue.assembly)).toBeLessThan(slow * 4);
    expect(queue.asked.visits).toHaveLength(1); // it lingers only after the last one
  });

  it("puts everything in place at once when nothing may move", () => {
    const { assembly } = crew();
    const led = part(200);
    const jumper = wire();
    assembly.add("part", "led1");
    assembly.setPart("led1", led);
    assembly.add("wire", "k");
    assembly.setWire("k", jumper);

    expect(assembly.tick(1000, false)).toBe(true);
    expect(assembly.busy).toBe(false);
    expect(led.group.visible).toBe(true);
    expect(led.group.position.equals(led.at)).toBe(true);
    expect(jumper.plugs.every((p) => p.visible)).toBe(true);
  });

  it("forgets a part or a wire that went away before its turn", () => {
    const { assembly } = crew();
    assembly.add("part", "led1");
    assembly.add("wire", "k");
    assembly.add("wire", "gone");
    assembly.drop("part", "led1");
    assembly.keepWires(new Set(["k"]));
    expect(assembly.left).toBe(1);
    expect(assembly.has("wire", "k")).toBe(true);
  });
});
