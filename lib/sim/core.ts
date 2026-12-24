// The Uno simulator. Plain TypeScript with no browser or Node APIs, so the same code runs
// in the workspace's Web Worker and headless in Node (tests now, the Test agent in M4).
import {
  adcConfig,
  AVRADC,
  avrInstruction,
  AVRIOPort,
  AVRTimer,
  AVRUSART,
  CPU,
  PinState,
  portBConfig,
  portCConfig,
  portDConfig,
  timer0Config,
  timer1Config,
  timer2Config,
  usart0Config,
} from "avr8js";
import { parseIntelHex, toProgramWords } from "./hex";
import { adcChannel, pinName, portBit, type PortName } from "./pins";

export const CLOCK_HZ = 16_000_000;
const ADC_REFERENCE_V = 5;

/** How the program has set up a pin, and its level. */
export type PinLevel = "HIGH" | "LOW" | "INPUT" | "INPUT_PULLUP";

/** A pin toggling at least this often counts as a tone (buzzer), not a blink. */
export const TONE_MIN_HZ = 50;
/** Window of simulated time used to measure a pin's toggle frequency. */
const TONE_WINDOW_MS = 25;
const MAX_EDGES = 256;

export class UnoSimulator {
  readonly cpu: CPU;
  private readonly ports: Record<PortName, AVRIOPort>;
  private readonly adc: AVRADC;
  private readonly usart: AVRUSART;
  /** Recent output edges per pin, as CPU cycle counts. */
  private readonly edges = new Map<string, number[]>();
  private serialText = "";

  /** Called with each chunk of text the program prints with Serial. */
  onSerial: ((text: string) => void) | null = null;

  constructor(hex: string) {
    this.cpu = new CPU(toProgramWords(parseIntelHex(hex)));
    // Timers drive millis()/delay() (timer0), Servo (timer1) and tone() (timer2).
    new AVRTimer(this.cpu, timer0Config);
    new AVRTimer(this.cpu, timer1Config);
    new AVRTimer(this.cpu, timer2Config);

    this.ports = {
      B: new AVRIOPort(this.cpu, portBConfig),
      C: new AVRIOPort(this.cpu, portCConfig),
      D: new AVRIOPort(this.cpu, portDConfig),
    };
    for (const name of ["B", "C", "D"] as const) {
      this.ports[name].addListener((value, oldValue) => this.recordEdges(name, value, oldValue));
    }

    this.adc = new AVRADC(this.cpu, adcConfig);
    this.usart = new AVRUSART(this.cpu, usart0Config, CLOCK_HZ);
    this.usart.onByteTransmit = (byte) => {
      const ch = String.fromCharCode(byte);
      this.serialText += ch;
      this.onSerial?.(ch);
    };
  }

  /** Simulated time since power-on. */
  get timeMs(): number {
    return (this.cpu.cycles / CLOCK_HZ) * 1000;
  }

  /** Everything printed with Serial so far. */
  get serial(): string {
    return this.serialText;
  }

  /** Runs the program for `ms` of simulated time. */
  runFor(ms: number): void {
    const end = this.cpu.cycles + Math.round((ms / 1000) * CLOCK_HZ);
    const cpu = this.cpu;
    while (cpu.cycles < end) {
      avrInstruction(cpu);
      cpu.tick();
    }
  }

  /** What analogRead() returns on an analog pin (0–1023). */
  setAnalog(pin: string, value: number): void {
    const ch = adcChannel(pin);
    if (ch === null) throw new Error(`${pin} is not an analog pin`);
    const v = Math.min(1023, Math.max(0, Math.round(value)));
    // avr8js reads floor(voltage / ref * 1024): aim at the middle of the step.
    this.adc.channelValues[ch] = ((v + 0.5) / 1024) * ADC_REFERENCE_V;
  }

  /** Drives a pin from outside, e.g. a push button pulling D2 to ground. */
  setDigitalInput(pin: string, high: boolean): void {
    const pb = portBit(pin);
    if (!pb) throw new Error(`${pin} is not an I/O pin`);
    this.ports[pb.port].setPin(pb.bit, high);
  }

  pinLevel(pin: string): PinLevel {
    const pb = portBit(pin);
    if (!pb) throw new Error(`${pin} is not an I/O pin`);
    switch (this.ports[pb.port].pinState(pb.bit)) {
      case PinState.High:
        return "HIGH";
      case PinState.Low:
        return "LOW";
      case PinState.InputPullUp:
        return "INPUT_PULLUP";
      default:
        return "INPUT";
    }
  }

  /** The pin's toggle frequency over the last few ms of simulated time; 0 if it isn't buzzing. */
  toneHz(pin: string): number {
    const list = this.edges.get(pin);
    if (!list || list.length < 4) return 0;
    const windowCycles = (TONE_WINDOW_MS / 1000) * CLOCK_HZ;
    const since = this.cpu.cycles - windowCycles;
    const recent = list.filter((c) => c >= since);
    if (recent.length < 4) return 0;
    const span = (recent[recent.length - 1]! - recent[0]!) / CLOCK_HZ;
    if (span <= 0) return 0;
    // Two edges per cycle of the square wave.
    const hz = (recent.length - 1) / 2 / span;
    return hz >= TONE_MIN_HZ ? Math.round(hz) : 0;
  }

  /**
   * Fraction of the last few ms the pin was HIGH (0–1). A steady pin gives 0 or 1;
   * analogWrite(pin, 64) gives about 0.25, which the workspace shows as LED brightness.
   */
  duty(pin: string): number {
    const level = this.pinLevel(pin);
    if (level !== "HIGH" && level !== "LOW") return 0;
    const now = this.cpu.cycles;
    const start = Math.max(0, now - (TONE_WINDOW_MS / 1000) * CLOCK_HZ);
    if (now <= start) return level === "HIGH" ? 1 : 0;

    const list = this.edges.get(pin) ?? [];
    let high = level === "HIGH";
    let t = now;
    let highCycles = 0;
    // Walk back through the edges; the level flips at each one.
    for (let i = list.length - 1; i >= 0 && list[i]! > start; i--) {
      if (high) highCycles += t - list[i]!;
      t = list[i]!;
      high = !high;
    }
    if (high) highCycles += t - start;
    return highCycles / (now - start);
  }

  private recordEdges(port: PortName, value: number, oldValue: number): void {
    const changed = value ^ oldValue;
    if (!changed) return;
    for (let bit = 0; bit < 8; bit++) {
      if (!(changed & (1 << bit))) continue;
      const name = pinName(port, bit);
      if (!name) continue;
      let list = this.edges.get(name);
      if (!list) this.edges.set(name, (list = []));
      list.push(this.cpu.cycles);
      if (list.length > MAX_EDGES) list.splice(0, list.length - MAX_EDGES);
    }
  }
}
