// Data the workspace page hands to its client components. Plain, serialisable and already
// localised on the server, so the browser needs no Zod and no full parts library.
import type { PinTypeLite } from "@/lib/netlist/bindings";
import type { Netlist } from "@/lib/netlist/schema";

export type WorkspacePin = { id: string; type: PinTypeLite; label: string };

export type WorkspacePart = {
  slug: string;
  name: string;
  /** One line: what the part is for. The buddy says it when asked "what is a fuse?". */
  job: string;
  category: string;
  simModel: string;
  image: string;
  pins: WorkspacePin[];
  defaultProps: Record<string, number | string>;
  /** Safe supply range (null for wires and resistors), for the live safety check. */
  ratedVoltage: { min: number; max: number } | null;
  /** Needs an adult's check before a real build (the relay module). */
  flagged: boolean;
  /** Analog sensors: the "Fake the real world" slider (from the part's Try it data). */
  slider?: {
    label: string;
    min: number;
    max: number;
    step: number;
    initial: number;
    minLabel: string;
    maxLabel: string;
    ranges: { max: number; label: string; tone: "success" | "warn" | "info" | "neutral" }[];
  };
};

export type WorkspaceProject = {
  slug: string;
  title: string;
  code: string;
  /** The circuit the student starts from (the reference circuit for now). */
  netlist: Netlist;
  /** The first-circuit bench (lib/bench): no Uno, no code, and the circuit works by itself. */
  bench?: boolean;
  /** A project saved with the account (lib/saved): its id, and the lab it was started in. */
  saved?: { id: string; base: string };
};
