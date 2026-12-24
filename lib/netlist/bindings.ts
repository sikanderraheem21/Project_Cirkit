// Zod-free on purpose: the workspace (client) uses this. Part pin data is passed in.
import { BOARD_ID, Circuit, isAnalogPin, isDigitalPin, isGroundPin, isPowerPin } from "./graph";
import type { Netlist } from "./schema";

export type PinTypeLite = "power" | "ground" | "digital" | "analog" | "pwm" | "i2c" | "passive";
export type PartPinsLite = { simModel: string; pins: { id: string; type: PinTypeLite }[] };
export type PartLookup = (slug: string) => PartPinsLite | undefined;

/** Where one signal pin of a part ends up on the board. */
export type SignalBinding = {
  /** "D8", "A0", "5V", "GND" … or null when it reaches nothing. */
  boardPin: string | null;
  /** Total resistance passed on the way (0 = direct wire). */
  ohms: number;
  /** More than one board pin reached: a wiring mistake worth flagging. */
  conflict: boolean;
};

export type Binding = {
  componentId: string;
  part: string;
  simModel: string;
  /** Keyed by the part's own pin id, e.g. { A: { boardPin: "D8", ohms: 0 } } for an LED. */
  signals: Record<string, SignalBinding>;
  /** Every power pin reaches 5V / 3V3 / VIN (true when the part has none). */
  powered: boolean;
  /** Every ground pin reaches GND (through resistors is fine; true when the part has none). */
  grounded: boolean;
};

const SIGNAL_TYPES = new Set<PinTypeLite>(["digital", "analog", "pwm", "i2c"]);

/** Prefer a real I/O pin over power/ground when a signal reaches several board pins. */
function rankBoardPin(pin: string): number {
  if (isDigitalPin(pin) || isAnalogPin(pin)) return 0;
  if (isPowerPin(pin)) return 1;
  if (isGroundPin(pin)) return 2;
  return 3;
}

export function computeBindings(netlist: Netlist, lookup: PartLookup): Binding[] {
  const circuit = new Circuit(netlist);
  const out: Binding[] = [];

  for (const comp of netlist.components) {
    if (comp.id === BOARD_ID) continue;
    const part = lookup(comp.part);
    if (!part) continue;

    const signals: Record<string, SignalBinding> = {};
    let powered = true;
    let grounded = true;

    for (const pin of part.pins) {
      const reached = circuit
        .reach(`${comp.id}.${pin.id}`)
        .sort((a, b) => rankBoardPin(a.boardPin) - rankBoardPin(b.boardPin) || a.ohms - b.ohms);

      if (pin.type === "power") {
        powered &&= reached.some((r) => isPowerPin(r.boardPin));
      } else if (pin.type === "ground") {
        grounded &&= reached.some((r) => isGroundPin(r.boardPin));
      } else if (SIGNAL_TYPES.has(pin.type)) {
        const io = reached.filter((r) => isDigitalPin(r.boardPin) || isAnalogPin(r.boardPin));
        const first = reached[0];
        signals[pin.id] = {
          boardPin: first?.boardPin ?? null,
          ohms: first?.ohms ?? 0,
          conflict: io.length > 1,
        };
      }
    }

    out.push({
      componentId: comp.id,
      part: comp.part,
      simModel: part.simModel,
      signals,
      powered,
      grounded,
    });
  }
  return out;
}

/** The first signal pin's board pin, which is all most simple parts need. */
export function primarySignal(b: Binding): SignalBinding | undefined {
  return Object.values(b.signals)[0];
}
