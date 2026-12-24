// Drives an UnoSimulator in real time and reports frames. Environment-free: the worker gives it
// postMessage and a clock; tests give it fakes.
import { UnoSimulator } from "./core";
import { IO_PINS } from "./pins";
import type { Frame, FromWorker, PinSnapshot, ToWorker } from "./protocol";

/** About 30 frames a second. */
export const FRAME_MS = 33;
/** Never try to catch up more than this much simulated time in one frame (after a stall). */
const MAX_CATCH_UP_MS = 100;
/** Share of each frame we may spend simulating, so the worker can still read messages. */
const BUSY_SHARE = 0.75;
const SLICE_MS = 1;

export class SimRunner {
  private sim: UnoSimulator | null = null;
  private hex: string | null = null;
  private running = false;
  private lastTick = 0;
  private speedPct = 0;
  private serialOut = "";
  /** Inputs survive reset and reload, like a real sensor still being on the board. */
  private readonly analog = new Map<string, number>();
  private readonly digital = new Map<string, boolean>();

  constructor(
    private readonly post: (msg: FromWorker) => void,
    private readonly now: () => number,
  ) {}

  handle(msg: ToWorker): void {
    try {
      switch (msg.type) {
        case "load":
          this.hex = msg.hex;
          this.boot();
          break;
        case "reset":
          this.boot();
          break;
        case "start":
          if (!this.sim) throw new Error("No program loaded.");
          this.running = true;
          this.lastTick = this.now();
          break;
        case "pause":
          this.running = false;
          this.speedPct = 0;
          break;
        case "setAnalog":
          this.analog.set(msg.pin, msg.value);
          this.sim?.setAnalog(msg.pin, msg.value);
          break;
        case "setInput":
          if (msg.high === null) this.digital.delete(msg.pin);
          else this.digital.set(msg.pin, msg.high);
          // Letting go: the pin floats back to what the program set (pull-up reads HIGH).
          this.sim?.setDigitalInput(msg.pin, msg.high ?? true);
          break;
      }
      if (msg.type !== "setAnalog" && msg.type !== "setInput") this.postFrame();
    } catch (err) {
      this.running = false;
      this.post({ type: "error", message: err instanceof Error ? err.message : String(err) });
    }
  }

  /** Called every FRAME_MS by the worker's timer. */
  tick(): void {
    if (!this.running || !this.sim) return;
    const start = this.now();
    const realMs = Math.min(start - this.lastTick, MAX_CATCH_UP_MS);
    this.lastTick = start;

    const budget = FRAME_MS * BUSY_SHARE;
    let simulated = 0;
    while (simulated < realMs && this.now() - start < budget) {
      const step = Math.min(SLICE_MS, realMs - simulated);
      this.sim.runFor(step);
      simulated += step;
    }
    const pct = realMs > 0 ? (simulated / realMs) * 100 : 100;
    // Smooth it so the number on screen doesn't jitter.
    this.speedPct = this.speedPct === 0 ? pct : this.speedPct * 0.8 + pct * 0.2;
    this.postFrame();
  }

  private boot(): void {
    if (!this.hex) throw new Error("No program loaded.");
    const sim = new UnoSimulator(this.hex);
    sim.onSerial = (text) => {
      this.serialOut += text;
    };
    for (const [pin, value] of this.analog) sim.setAnalog(pin, value);
    for (const [pin, high] of this.digital) sim.setDigitalInput(pin, high);
    this.sim = sim;
    this.running = false;
    this.speedPct = 0;
    this.serialOut = "";
  }

  private postFrame(): void {
    const sim = this.sim;
    const pins: Record<string, PinSnapshot> = {};
    if (sim) {
      for (const pin of IO_PINS) {
        pins[pin] = { level: sim.pinLevel(pin), duty: sim.duty(pin), toneHz: sim.toneHz(pin) };
      }
    }
    const frame: Frame = {
      type: "frame",
      running: this.running,
      timeMs: sim ? sim.timeMs : 0,
      speedPct: Math.round(this.speedPct),
      pins,
      serial: this.serialOut,
    };
    this.serialOut = "";
    this.post(frame);
  }
}
