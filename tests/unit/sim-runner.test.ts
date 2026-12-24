import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Frame, FromWorker } from "@/lib/sim/protocol";
import { FRAME_MS, SimRunner } from "@/lib/sim/runner";

const HEX = readFileSync(join(process.cwd(), "fixtures/hex/thirsty-plant-alarm.hex"), "utf8");

function setup() {
  let clock = 0;
  const out: FromWorker[] = [];
  const runner = new SimRunner(
    (m) => out.push(m),
    () => clock,
  );
  const lastFrame = () => out.filter((m): m is Frame => m.type === "frame").at(-1)!;
  /** Advance the fake clock and tick once per frame, like the worker's timer. */
  const play = (ms: number) => {
    for (let t = 0; t < ms; t += FRAME_MS) {
      clock += FRAME_MS;
      runner.tick();
    }
  };
  const jump = (ms: number) => {
    clock += ms;
    runner.tick();
  };
  return { runner, out, lastFrame, play, jump };
}

describe("SimRunner", () => {
  it("refuses to start with no program", () => {
    const { runner, out } = setup();
    runner.handle({ type: "start" });
    expect(out).toEqual([{ type: "error", message: "No program loaded." }]);
  });

  it("runs in real time and reports pins, tone, duty and serial", () => {
    const { runner, lastFrame, play } = setup();
    runner.handle({ type: "setAnalog", pin: "A0", value: 600 });
    runner.handle({ type: "load", hex: HEX });
    expect(lastFrame()).toMatchObject({ running: false, timeMs: 0 });

    runner.handle({ type: "start" });
    play(FRAME_MS * 3);
    const f = lastFrame();
    expect(f.running).toBe(true);
    expect(f.timeMs).toBeCloseTo(FRAME_MS * 3, 0);
    expect(f.speedPct).toBe(100);
    expect(f.pins.D8).toMatchObject({ level: "HIGH", duty: 1 });
    expect(f.pins.D9!.toneHz).toBeGreaterThan(900);
    expect(f.pins.D9!.toneHz).toBeLessThan(1100);
    expect(f.pins.D7).toMatchObject({ level: "INPUT", duty: 0, toneHz: 0 });
  });

  it("sends serial text once, in the frame after it was printed", () => {
    const { runner, out, play } = setup();
    runner.handle({ type: "setAnalog", pin: "A0", value: 350 });
    runner.handle({ type: "load", hex: HEX });
    runner.handle({ type: "start" });
    play(300);
    const text = out.map((m) => (m.type === "frame" ? m.serial : "")).join("");
    expect(text).toBe("350\r\n");
  });

  it("keeps sensor values across reset, and pause stops time", () => {
    const { runner, lastFrame, play } = setup();
    runner.handle({ type: "load", hex: HEX });
    runner.handle({ type: "setAnalog", pin: "A0", value: 600 });
    runner.handle({ type: "start" });
    play(100);
    runner.handle({ type: "pause" });
    const paused = lastFrame().timeMs;
    play(100);
    expect(lastFrame().timeMs).toBe(paused);

    runner.handle({ type: "reset" });
    expect(lastFrame()).toMatchObject({ running: false, timeMs: 0 });
    runner.handle({ type: "start" });
    play(100);
    expect(lastFrame().pins.D8!.level).toBe("HIGH");
  });

  it("does not try to catch up a long stall all at once", () => {
    const { runner, lastFrame, jump } = setup();
    runner.handle({ type: "load", hex: HEX });
    runner.handle({ type: "start" });
    jump(5000); // the tab was in the background
    expect(lastFrame().timeMs).toBeLessThanOrEqual(101);
  });
});
