import { describe, expect, it } from "vitest";
import { benchOutputs, needleShare, readingText } from "@/lib/bench/outputs";
import en from "@/messages/en.json";
import ur from "@/messages/ur.json";
import { BENCH_BUILD } from "@/lib/bench/build";
import { BENCH_ONLY_MODELS, BENCH_PARTS, benchSpot } from "@/lib/bench/parts";
import { blow, settle, solveBench, WORKING_NOTES, type PartState } from "@/lib/bench/solve";
import { BENCH_STARTER } from "@/lib/bench/starter";
import { LAYOUTS } from "@/lib/canvas/layout";
import { setProp } from "@/lib/netlist/edit";
import type { Netlist } from "@/lib/netlist/schema";
import { getPart } from "@/lib/parts";
import { buildBenchDiagram } from "@/lib/schematic/bench";
import { SYMBOL_W, twoPinSymbol } from "@/lib/schematic/symbols";
import { parseCommand, type VoicePart } from "@/lib/voice/commands";
import { glowFor, wireTargets } from "@/lib/workspace/targets";

type Wire = [string, string];
const WORKING = [...WORKING_NOTES];

/** A bench from part ids ("cell1" is a cell, "bulb2" a bulb …) and wires as "id.pin" pairs. */
function bench(ids: string[], wires: Wire[], props: Record<string, Record<string, number>> = {}) {
  const slug: Record<string, string> = {
    cell: "cell-aa",
    bulb: "torch-bulb",
    switch: "switch",
    fuse: "fuse",
    motor: "gear-motor-tt",
    magnet: "electromagnet",
    voltmeter: "voltmeter",
    ammeter: "ammeter",
    coin: "coin",
    pencil: "pencil",
    eraser: "eraser",
  };
  const end = (key: string) => {
    const dot = key.indexOf(".");
    return { c: key.slice(0, dot), pin: key.slice(dot + 1) };
  };
  const netlist: Netlist = {
    board: "arduino-uno",
    components: ids.map((id) => ({
      id,
      part: slug[id.replace(/\d+$/, "")]!,
      props: props[id] ?? {},
    })),
    wires: wires.map(([a, b]) => ({ from: end(a), to: end(b), color: "signal" as const })),
  };
  return netlist;
}

/** Cells in a row feeding one loop through the parts given, each joined to the next. */
function loop(cells: number, parts: string[], props: Record<string, Record<string, number>> = {}) {
  const cellIds = Array.from({ length: cells }, (_, i) => `cell${i + 1}`);
  const wires: Wire[] = [];
  for (let i = 1; i < cells; i++) wires.push([`cell${i}.+`, `cell${i + 1}.-`]);
  const first = (id: string) => (id.startsWith("motor") ? `${id}.+` : `${id}.1`);
  const second = (id: string) => (id.startsWith("motor") ? `${id}.-` : `${id}.2`);
  let from = `cell${cells}.+`;
  for (const id of parts) {
    wires.push([from, first(id)]);
    from = second(id);
  }
  wires.push([from, "cell1.-"]);
  return bench([...cellIds, ...parts], wires, props);
}

const bulb = (s: Record<string, PartState>, id: string) => s[id] as PartState & { kind: "bulb" };

describe("the first-circuit bench: what a circuit does", () => {
  it("lights a bulb only in a complete loop", () => {
    const open = bench(["cell1", "bulb1"], [["cell1.+", "bulb1.1"]]);
    expect(bulb(solveBench(open).parts, "bulb1").brightness).toBeLessThan(0.001);
    expect(solveBench(open).note).toBe("noLoop");

    const closed = solveBench(loop(1, ["bulb1"]));
    expect(bulb(closed.parts, "bulb1").brightness).toBeGreaterThan(0.2);
    expect(closed.note).toBe("bulbDim");
  });

  it("makes the bulb brighter with a second cell, and burns it out with a third", () => {
    const one = bulb(solveBench(loop(1, ["bulb1"])).parts, "bulb1");
    const two = solveBench(loop(2, ["bulb1"]));
    expect(bulb(two.parts, "bulb1").brightness).toBeGreaterThan(one.brightness * 2);
    expect(bulb(two.parts, "bulb1").over).toBe(false);
    expect(two.note).toBe("bulbBright");
    expect(two.blowing).toEqual([]);

    const three = solveBench(loop(3, ["bulb1"]));
    expect(three.blowing).toEqual(["bulb1"]);
    const after = solveBench(settle(loop(3, ["bulb1"])));
    expect(bulb(after.parts, "bulb1").blown).toBe(true);
    expect(bulb(after.parts, "bulb1").brightness).toBeLessThan(0.001);
    expect(after.note).toBe("bulbBlown");
    expect(after.blowing).toEqual([]);
  });

  it("a blown bulb stays blown until a new one is put in", () => {
    const burnt = settle(loop(3, ["bulb1"]));
    // Taking a cell away does not mend it.
    const fewer = { ...burnt, components: burnt.components.filter((c) => c.id !== "cell3") };
    expect(solveBench(fewer).note).toBe("bulbBlown");
    const mended = setProp(loop(2, ["bulb1"], { bulb1: { blown: 1 } }), "bulb1", "blown", 0);
    expect(solveBench(mended).note).toBe("bulbBright");
  });

  it("an open switch breaks the loop, and says so", () => {
    const off = solveBench(loop(2, ["switch1", "bulb1"]));
    expect(bulb(off.parts, "bulb1").brightness).toBeLessThan(0.001);
    expect(off.note).toBe("switchOpen");
    const on = solveBench(loop(2, ["switch1", "bulb1"], { switch1: { closed: 1 } }));
    expect(on.note).toBe("bulbBright");
  });

  it("two bulbs in a row are dimmer than two side by side", () => {
    const row = solveBench(loop(2, ["bulb1", "bulb2"]));
    expect(row.note).toBe("bulbsShare");
    const side = solveBench(
      bench(
        ["cell1", "cell2", "bulb1", "bulb2"],
        [
          ["cell1.+", "cell2.-"],
          ["cell2.+", "bulb1.1"],
          ["cell2.+", "bulb2.1"],
          ["bulb1.2", "cell1.-"],
          ["bulb2.2", "cell1.-"],
        ],
      ),
    );
    expect(bulb(side.parts, "bulb1").brightness).toBeGreaterThan(
      bulb(row.parts, "bulb1").brightness * 2,
    );
    expect(side.blowing).toEqual([]);
  });

  it("a wire straight across a cell is a short circuit: the cell gets hot", () => {
    const short = solveBench(bench(["cell1"], [["cell1.+", "cell1.-"]]));
    expect(short.parts.cell1).toMatchObject({ kind: "cell", hot: true });
    expect(short.note).toBe("short");
    // A bulb in the loop is no short.
    expect(solveBench(loop(2, ["bulb1"])).parts.cell1).toMatchObject({ hot: false });
  });

  it("a fuse in a shorted loop blows, and that saves the cell", () => {
    const shorted = loop(1, ["fuse1"]);
    expect(solveBench(shorted).blowing).toEqual(["fuse1"]);
    const after = solveBench(settle(shorted));
    expect(after.parts.fuse1).toMatchObject({ kind: "fuse", blown: true });
    expect(after.parts.cell1).toMatchObject({ hot: false });
    expect(after.note).toBe("fuseBlown");
  });

  it("a fuse lets a working bulb's current through", () => {
    const ok = solveBench(loop(2, ["fuse1", "bulb1"]));
    expect(ok.blowing).toEqual([]);
    expect(ok.note).toBe("bulbBright");
  });

  it("the fuse goes before the bulb when both are over their limit, and saves it", () => {
    const n = loop(4, ["fuse1", "bulb1"]);
    const before = solveBench(n);
    expect(before.parts.fuse1).toMatchObject({ over: true });
    expect(before.parts.bulb1).toMatchObject({ over: true });
    expect(before.blowing).toEqual(["fuse1"]);
    const after = solveBench(settle(n));
    expect(after.parts.fuse1).toMatchObject({ blown: true });
    expect(after.parts.bulb1).toMatchObject({ blown: false });
  });

  it("cells that face each other push against each other", () => {
    const n = bench(
      ["cell1", "cell2", "bulb1"],
      [
        ["cell1.+", "cell2.+"],
        ["cell2.-", "bulb1.1"],
        ["bulb1.2", "cell1.-"],
      ],
    );
    const s = solveBench(n);
    expect(bulb(s.parts, "bulb1").brightness).toBeLessThan(0.001);
    expect(s.note).toBe("opposed");
  });

  it("a motor turns, and turns the other way when its wires are swapped", () => {
    const forward = solveBench(loop(2, ["motor1"]));
    expect(forward.parts.motor1).toMatchObject({ kind: "motor" });
    const speed = (forward.parts.motor1 as PartState & { kind: "motor" }).speed;
    expect(speed).toBeGreaterThan(0.3);
    expect(forward.note).toBe("motorOn");
    const back = solveBench(
      bench(
        ["cell1", "motor1"],
        [
          ["cell1.+", "motor1.-"],
          ["motor1.+", "cell1.-"],
        ],
      ),
    );
    expect((back.parts.motor1 as PartState & { kind: "motor" }).speed).toBeLessThan(-0.1);
  });

  it("an electromagnet pulls only while current runs", () => {
    expect(solveBench(loop(1, ["switch1", "magnet1"])).note).toBe("switchOpen");
    const on = solveBench(loop(1, ["switch1", "magnet1"], { switch1: { closed: 1 } }));
    expect(on.note).toBe("magnetOn");
    expect(benchOutputs(on).magnet1).toMatchObject({ kind: "magnet" });
  });

  it("says what is missing", () => {
    expect(solveBench(bench([], [])).note).toBe("empty");
    expect(solveBench(bench(["bulb1"], [])).note).toBe("noCell");
  });

  it("blow marks only the parts named", () => {
    const n = loop(1, ["fuse1", "bulb1"]);
    const after = blow(n, ["fuse1"]);
    expect(after.components.find((c) => c.id === "fuse1")!.props.blown).toBe(1);
    expect(after.components.find((c) => c.id === "bulb1")!.props.blown).toBeUndefined();
    expect(blow(n, [])).toBe(n);
  });
});

describe("the first-circuit bench: the voltmeter and the ammeter", () => {
  type Volt = Extract<PartState, { kind: "voltmeter" }>;
  type Amp = Extract<PartState, { kind: "ammeter" }>;
  /** One cell and one bulb in a loop, with room for a meter. */
  const lit: Wire[] = [
    ["cell1.+", "bulb1.1"],
    ["bulb1.2", "cell1.-"],
  ];

  it("a voltmeter across the bulb reads the bulb's push, and the bulb stays as bright", () => {
    const plain = solveBench(bench(["cell1", "bulb1"], lit));
    const withMeter = solveBench(
      bench(
        ["cell1", "bulb1", "voltmeter1"],
        [...lit, ["voltmeter1.+", "bulb1.1"], ["voltmeter1.-", "bulb1.2"]],
      ),
    );
    const before = plain.parts.bulb1 as Extract<PartState, { kind: "bulb" }>;
    const after = withMeter.parts.bulb1 as Extract<PartState, { kind: "bulb" }>;
    expect((withMeter.parts.voltmeter1 as Volt).volts).toBeCloseTo(after.volts, 4);
    expect(after.brightness).toBeCloseTo(before.brightness, 4);
    expect(withMeter.note).toBe(plain.note);
  });

  it("a voltmeter with its ends swapped reads below zero", () => {
    const state = solveBench(
      bench(
        ["cell1", "bulb1", "voltmeter1"],
        [...lit, ["voltmeter1.-", "bulb1.1"], ["voltmeter1.+", "bulb1.2"]],
      ),
    );
    expect((state.parts.voltmeter1 as Volt).volts).toBeLessThan(-1);
  });

  it("a voltmeter in the loop stops the current, reads the whole cell, and the line says why", () => {
    const state = solveBench(
      bench(
        ["cell1", "bulb1", "voltmeter1"],
        [
          ["cell1.+", "voltmeter1.+"],
          ["voltmeter1.-", "bulb1.1"],
          ["bulb1.2", "cell1.-"],
        ],
      ),
    );
    expect((state.parts.voltmeter1 as Volt).volts).toBeCloseTo(1.5, 2);
    expect(benchOutputs(state).bulb1).toEqual({ kind: "idle" });
    expect(state.note).toBe("meterInLoop");
  });

  it("an ammeter in the loop reads the loop's current and hardly changes it", () => {
    const plain = solveBench(bench(["cell1", "bulb1"], lit));
    const state = solveBench(
      bench(
        ["cell1", "bulb1", "ammeter1"],
        [
          ["cell1.+", "ammeter1.+"],
          ["ammeter1.-", "bulb1.1"],
          ["bulb1.2", "cell1.-"],
        ],
      ),
    );
    const bulb = state.parts.bulb1 as Extract<PartState, { kind: "bulb" }>;
    const before = plain.parts.bulb1 as Extract<PartState, { kind: "bulb" }>;
    expect((state.parts.ammeter1 as Amp).amps).toBeCloseTo(bulb.amps, 6);
    expect(bulb.amps).toBeCloseTo(before.amps, 2);
    expect(WORKING).toContain(state.note);
  });

  it("an ammeter straight across a cell is a short circuit", () => {
    const state = solveBench(
      bench(
        ["cell1", "ammeter1"],
        [
          ["cell1.+", "ammeter1.+"],
          ["ammeter1.-", "cell1.-"],
        ],
      ),
    );
    expect(state.note).toBe("short");
    expect((state.parts.ammeter1 as Amp).amps).toBeGreaterThan(2);
  });

  it("an ammeter across the bulb takes the current, and the bulb goes out", () => {
    const state = solveBench(
      bench(
        ["cell1", "bulb1", "ammeter1"],
        [...lit, ["ammeter1.+", "bulb1.1"], ["ammeter1.-", "bulb1.2"]],
      ),
    );
    expect(benchOutputs(state).bulb1).toEqual({ kind: "idle" });
  });

  it("the needle stops at the ends of its scale, and the window shows two decimals", () => {
    expect(needleShare({ kind: "reading", unit: "V", value: 2.5 })).toBeCloseTo(0.5, 6);
    expect(needleShare({ kind: "reading", unit: "A", value: 9 })).toBeCloseTo(1.06, 6);
    expect(needleShare({ kind: "reading", unit: "V", value: -3 })).toBeCloseTo(-0.06, 6);
    expect(readingText({ kind: "reading", unit: "A", value: 0.1789 })).toBe("0.18 A");
    expect(readingText({ kind: "reading", unit: "V", value: -0.0001 })).toBe("0.00 V");
  });
});

describe("the first-circuit bench: conductors and insulators", () => {
  const through = (thing: string) =>
    solveBench(
      bench(
        ["cell1", "bulb1", thing],
        [
          ["cell1.+", `${thing}.1`],
          [`${thing}.2`, "bulb1.1"],
          ["bulb1.2", "cell1.-"],
        ],
      ),
    );
  const light = (thing: string) => {
    const out = benchOutputs(through(thing)).bulb1!;
    return out.kind === "led" ? out.brightness : 0;
  };

  it("a coin lets the current through: the bulb lights as with a plain wire", () => {
    expect(light("coin1")).toBeGreaterThan(0.05);
    expect(WORKING).toContain(through("coin1").note);
  });

  it("a pencil's graphite lets a little through: the bulb is dimmer than with the coin", () => {
    expect(light("pencil1")).toBeGreaterThan(0.02);
    expect(light("pencil1")).toBeLessThan(light("coin1"));
  });

  it("a voltmeter across the eraser is used the right way: the line still says insulator", () => {
    const state = solveBench(
      bench(
        ["cell1", "bulb1", "eraser1", "voltmeter1"],
        [
          ["cell1.+", "eraser1.1"],
          ["eraser1.2", "bulb1.1"],
          ["bulb1.2", "cell1.-"],
          ["voltmeter1.+", "eraser1.1"],
          ["voltmeter1.-", "eraser1.2"],
        ],
      ),
    );
    expect(state.note).toBe("insulator");
    expect((state.parts.voltmeter1 as { volts: number }).volts).toBeCloseTo(1.5, 2);
  });

  it("says insulator, or meter in the loop, before the switch is closed too", () => {
    const withSwitch = (thing: string, a: string, b: string) =>
      solveBench(
        bench(
          ["cell1", "switch1", "bulb1", thing],
          [
            ["cell1.+", "switch1.1"],
            ["switch1.2", `${thing}.${a}`],
            [`${thing}.${b}`, "bulb1.1"],
            ["bulb1.2", "cell1.-"],
          ],
        ),
      ).note;
    expect(withSwitch("eraser1", "1", "2")).toBe("insulator");
    expect(withSwitch("voltmeter1", "+", "-")).toBe("meterInLoop");
  });

  it("a new part lands clear of the starter circuit's parts", () => {
    const spot = benchSpot(BENCH_STARTER.components.length, BENCH_STARTER.components);
    for (const c of BENCH_STARTER.components) {
      const apart = Math.abs((c.x ?? 0) - spot.x) >= 180 || Math.abs((c.y ?? 0) - spot.y) >= 150;
      expect(apart, c.id).toBe(true);
    }
  });

  it("an eraser lets nothing through, and the line says it is an insulator", () => {
    expect(light("eraser1")).toBe(0);
    expect(through("eraser1").note).toBe("insulator");
  });
});

describe("the first-circuit bench: the current in each wire", () => {
  const closed = setProp(BENCH_STARTER, "switch1", "closed", 1);

  it("is nothing while the switch is open", () => {
    expect(solveBench(BENCH_STARTER).flow).toEqual([0, 0, 0]);
  });

  it("runs round the loop one way, out of the cell's plus, the same in every wire", () => {
    // The starter's wires are drawn in the loop's own order: plus → switch → bulb → minus.
    const { flow, parts } = solveBench(closed);
    expect(flow).toHaveLength(closed.wires.length);
    for (const amps of flow) expect(amps).toBeGreaterThan(0.01);
    expect(flow[1]).toBeCloseTo(flow[0]!, 6);
    expect(flow[2]).toBeCloseTo(flow[0]!, 6);
    const bulb = parts.bulb1 as Extract<PartState, { kind: "bulb" }>;
    expect(flow[0]).toBeCloseTo(bulb.amps, 6);
  });

  it("is below zero in a wire drawn against the flow", () => {
    const [first, ...rest] = closed.wires;
    const turned: Netlist = {
      ...closed,
      wires: [{ ...first!, from: first!.to, to: first!.from }, ...rest],
    };
    const flow = solveBench(turned).flow;
    expect(flow[0]).toBeLessThan(-0.01);
    expect(flow[1]).toBeGreaterThan(0.01);
  });

  it("splits between two bulbs side by side, and a wire that doubles another carries none", () => {
    const two: Netlist = {
      ...closed,
      components: [
        ...closed.components,
        { id: "bulb2", part: "torch-bulb", x: 400, y: 220, props: {} },
      ],
      wires: [
        ...closed.wires,
        { from: { c: "bulb1", pin: "2" }, to: { c: "bulb2", pin: "2" }, color: "signal" },
        { from: { c: "bulb2", pin: "1" }, to: { c: "bulb1", pin: "1" }, color: "signal" },
      ],
    };
    const flow = solveBench(two).flow;
    // The wire from the switch carries both bulbs' current; the link to the second bulb, one.
    expect(flow[1]).toBeCloseTo(flow[3]! * 2, 6);
    expect(flow[3]).toBeGreaterThan(0.01);
    expect(flow[4]).toBeCloseTo(flow[3]!, 6);
    const doubled: Netlist = { ...closed, wires: [...closed.wires, closed.wires[0]!] };
    expect(solveBench(doubled).flow.filter((amps) => amps !== 0)).toHaveLength(3);
  });
});

describe("the first-circuit bench: the buddy builds it", () => {
  it("starts empty and adds one part or one wire at a time", () => {
    expect(BENCH_BUILD[0]!.netlist.components).toEqual([]);
    for (let i = 1; i < BENCH_BUILD.length - 1; i++) {
      const before = BENCH_BUILD[i - 1]!.netlist;
      const after = BENCH_BUILD[i]!.netlist;
      const added =
        after.components.length -
        before.components.length +
        after.wires.length -
        before.wires.length;
      expect(added, BENCH_BUILD[i]!.key).toBe(1);
      // A wire only ever joins parts that are already on the bench.
      const ids = new Set(after.components.map((c) => c.id));
      for (const w of after.wires) expect(ids.has(w.from.c) && ids.has(w.to.c)).toBe(true);
    }
  });

  it("ends on the whole circuit with the switch left open for the student", () => {
    const last = BENCH_BUILD.at(-1)!;
    expect(last.key).toBe("yourTurn");
    expect(last.netlist).toEqual(BENCH_STARTER);
    expect(solveBench(last.netlist).note).toBe("switchOpen");
    // Nothing lights before the student closes the switch.
    for (const step of BENCH_BUILD)
      expect(solveBench(step.netlist).flow.every((a) => a === 0)).toBe(true);
  });

  it("has a line for every step, in both languages", () => {
    const keys = BENCH_BUILD.map((s) => s.key).sort();
    expect(Object.keys(en.bench.build).sort()).toEqual(keys);
    expect(Object.keys(ur.bench.build).sort()).toEqual(keys);
  });
});

describe("the first-circuit bench: its parts", () => {
  it("every bench part is in the library with a layout and a diagram symbol", () => {
    for (const slug of BENCH_PARTS) {
      const part = getPart(slug);
      expect(part, slug).toBeDefined();
      expect(LAYOUTS[slug], slug).toBeDefined();
      expect(part!.pins.length, slug).toBe(2);
      expect(twoPinSymbol(slug), slug).not.toBeNull();
    }
  });

  it("the starter circuit is a loop that lights when its switch is closed", () => {
    for (const c of BENCH_STARTER.components) {
      expect(BENCH_PARTS as readonly string[]).toContain(c.part);
    }
    expect(solveBench(BENCH_STARTER).note).toBe("switchOpen");
    const closed = setProp(BENCH_STARTER, "switch1", "closed", 1);
    expect(solveBench(closed).note).toBe("bulbDim");
    expect(benchOutputs(solveBench(closed)).bulb1).toMatchObject({ kind: "led" });
  });

  it("keeps bench-only parts apart, and new parts clear of each other", () => {
    expect(BENCH_ONLY_MODELS.has(getPart("cell-aa")!.simModel)).toBe(true);
    expect(BENCH_ONLY_MODELS.has(getPart("led-red")!.simModel)).toBe(false);
    const spots = Array.from({ length: 6 }, (_, i) => benchSpot(i));
    expect(new Set(spots.map((s) => `${s.x},${s.y}`)).size).toBe(6);
  });
});

describe("the first-circuit bench: voice", () => {
  const benchParts: readonly string[] = BENCH_PARTS;
  const parts = (locale: "en" | "ur"): VoicePart[] =>
    benchParts.map((slug) => {
      const p = getPart(slug)!;
      return { slug, name: p.name[locale] ?? p.name.en, pins: p.pins };
    });
  const hear = (text: string, netlist: Netlist = BENCH_STARTER, locale: "en" | "ur" = "en") =>
    parseCommand(text, { parts: parts(locale), netlist, noBoard: true });

  it.each([
    ["add a cell", "cell-aa"],
    ["add a battery", "cell-aa"],
    ["add a bulb", "torch-bulb"],
    ["put a light", "torch-bulb"],
    ["add a switch", "switch"],
    ["add a fuse", "fuse"],
    ["add a motor", "gear-motor-tt"],
    ["add a magnet", "electromagnet"],
  ])("%s", (said, slug) => {
    expect(hear(said)).toEqual({ kind: "addPart", slug });
  });

  it("adds parts in Urdu", () => {
    expect(hear("سیل لگاؤ", BENCH_STARTER, "ur")).toEqual({ kind: "addPart", slug: "cell-aa" });
    expect(hear("فیوز لگائیں", BENCH_STARTER, "ur")).toEqual({ kind: "addPart", slug: "fuse" });
  });

  it.each([
    ["close the switch", true],
    ["turn on the switch", true],
    ["switch it on", true],
    ["turn the light on", true],
    ["open the switch", false],
    ["turn off the switch", false],
    ["switch off", false],
    ["سوئچ بند کرو", true],
    ["سوئچ کھولو", false],
  ])("%s", (said, closed) => {
    expect(hear(said)).toEqual({ kind: "setSwitch", id: "switch1", closed });
  });

  it("says so when there is no switch to work", () => {
    const none = bench(["cell1", "bulb1"], []);
    expect(hear("close the switch", none)).toEqual({ kind: "unclear", why: "notOnBench" });
  });

  it("leaves the Uno lab's sentences alone", () => {
    // Without `noBoard`, "close the switch" is not a command (a push button is not closed by voice).
    const uno = parseCommand("close the switch", { parts: parts("en"), netlist: BENCH_STARTER });
    expect(uno.kind).not.toBe("setSwitch");
    expect(
      parseCommand("why is it dark", { parts: parts("en"), netlist: BENCH_STARTER }).kind,
    ).toBe("question");
  });

  it("answers what a part is, and why the circuit does what it does", () => {
    expect(hear("what is a fuse")).toEqual({ kind: "whatIs", slug: "fuse" });
    expect(hear("what does a cell do")).toEqual({ kind: "whatIs", slug: "cell-aa" });
    expect(hear("tell me about the bulb")).toEqual({ kind: "whatIs", slug: "torch-bulb" });
    expect(hear("فیوز کیا ہے", BENCH_STARTER, "ur")).toEqual({ kind: "whatIs", slug: "fuse" });
    expect(hear("why is it dark")).toEqual({ kind: "why" });
    expect(hear("what happened")).toEqual({ kind: "why" });
    // About the whole thing, not one part.
    expect(hear("what is this").kind).toBe("explain");
  });

  it("joins two parts, and takes plus and minus as a cell's ends, never an Uno pin", () => {
    const loose = bench(["cell1", "bulb1"], []);
    expect(hear("connect the cell to the bulb", loose)).toEqual({
      kind: "connect",
      a: { c: "cell1", pin: "+" },
      b: { c: "bulb1", pin: "1" },
    });
    expect(hear("connect the minus of the cell to the bulb", loose)).toEqual({
      kind: "connect",
      a: { c: "cell1", pin: "-" },
      b: { c: "bulb1", pin: "1" },
    });
    // One part named and no place: a wire is held at it, and the pins that fit glow.
    expect(hear("connect the bulb", loose)).toEqual({
      kind: "startWire",
      from: { c: "bulb1", pin: "1" },
    });
  });
});

describe("the first-circuit bench: where a wire can go", () => {
  const lookup = (slug: string) => getPart(slug);
  const names = (ends: { c: string; pin: string }[]) => ends.map((e) => `${e.c}.${e.pin}`);

  it("offers the free pins of the other parts, and no Uno pin", () => {
    const loose = bench(["cell1", "bulb1", "switch1"], [["cell1.+", "switch1.1"]]);
    const { ends, best } = wireTargets(loose, { c: "bulb1", pin: "1" }, lookup, true);
    expect(names(ends)).toEqual(["cell1.-", "switch1.2"]);
    expect(best).toBeNull();
    expect(names(ends).some((n) => n.startsWith("uno."))).toBe(false);
  });

  it("offers wired pins when none is free, so a second bulb can go side by side", () => {
    const full = { ...BENCH_STARTER };
    full.components = [...full.components, { id: "bulb2", part: "torch-bulb", props: {} }];
    const { ends } = wireTargets(full, { c: "bulb2", pin: "1" }, lookup, true);
    expect(names(ends)).toContain("bulb1.1");
    expect(names(ends)).toContain("cell1.+");
  });

  it("glows with it", () => {
    const loose = bench(["cell1", "bulb1"], []);
    const glow = glowFor(loose, lookup, {
      pending: { c: "cell1", pin: "+" },
      connecting: false,
      selected: null,
      boardless: true,
    });
    expect([...glow.pins.keys()].sort()).toEqual(["bulb1.1", "bulb1.2"]);
  });
});

describe("the first-circuit bench: its diagram", () => {
  const d = buildBenchDiagram(BENCH_STARTER);

  it("draws a symbol for every part and no Uno", () => {
    expect(d.symbols.map((s) => `${s.id}:${s.kind}`).sort()).toEqual([
      "bulb1:lamp",
      "cell1:cell",
      "switch1:switch",
    ]);
    expect(d.board.w).toBe(0);
    expect(d.blocks).toEqual([]);
    expect(d.wires).toHaveLength(3);
  });

  it("puts a cell's plus where the drawing has it: on the right", () => {
    expect(d.symbols.find((s) => s.id === "cell1")!.flip).toBe(true);
  });

  it("runs every wire in level and upright pieces that end on its two pins", () => {
    const cell = d.symbols.find((s) => s.id === "cell1")!;
    const sw = d.symbols.find((s) => s.id === "switch1")!;
    // cell1.+ (the right end of the mirrored cell) to switch1.1 (the switch's left end).
    expect(d.wires[0]![0]).toEqual({ x: cell.x + SYMBOL_W, y: cell.y });
    expect(d.wires[0]!.at(-1)).toEqual({ x: sw.x, y: sw.y });
    for (const line of d.wires) {
      for (let i = 1; i < line.length; i++) {
        expect(line[i]!.x === line[i - 1]!.x || line[i]!.y === line[i - 1]!.y).toBe(true);
      }
    }
  });

  it("keeps a wire out of the other symbols", () => {
    const boxes = d.symbols.map((s) => ({ x1: s.x + 2, x2: s.x + SYMBOL_W - 2, y: s.y }));
    for (const line of d.wires) {
      for (let i = 1; i < line.length; i++) {
        const [a, b] = [line[i - 1]!, line[i]!];
        if (a.y !== b.y) continue;
        const [x1, x2] = [Math.min(a.x, b.x), Math.max(a.x, b.x)];
        expect(boxes.some((box) => box.y === a.y && x1 < box.x2 && x2 > box.x1)).toBe(false);
      }
    }
  });

  it("an empty bench still has room to draw in", () => {
    const empty = buildBenchDiagram({ board: "arduino-uno", components: [], wires: [] });
    expect(empty.bounds.w).toBeGreaterThan(0);
    expect(empty.symbols).toEqual([]);
  });
});
