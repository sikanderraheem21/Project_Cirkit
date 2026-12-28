// Workspace state: the circuit being edited, what is selected, and the simulator's latest
// frame. One workspace is open at a time, so a single module-level store is enough.
import { create } from "zustand";
import {
  addComponent,
  addWire,
  defaultWireColor,
  moveComponent,
  removeComponent,
  removeWire,
  setProp,
  setWireColor,
  type PinTypeOf,
} from "@/lib/netlist/edit";
import type { Endpoint, Netlist, WireColor } from "@/lib/netlist/schema";
import type { CompileDiagnostic } from "@/lib/compile/schema";
import type { Frame } from "@/lib/sim/protocol";

export type Selection = { kind: "component"; id: string } | { kind: "wire"; index: number } | null;

export type SimStatus = "idle" | "compiling" | "running" | "paused";
export type SimProblem =
  | { kind: "compile"; diagnostics: CompileDiagnostic[] }
  | { kind: "offline" }
  | { kind: "busy" }
  | { kind: "crash"; message: string };

/** Keep the serial monitor light on slow phones. */
const SERIAL_MAX_CHARS = 6000;

type WorkspaceState = {
  /** Which project the state belongs to (null until the page has loaded it). */
  loadedFor: string | null;
  /** The first-circuit bench: there is no Uno, so nothing draws one or offers its pins. */
  boardless: boolean;
  netlist: Netlist;
  /** The sketch being edited. */
  code: string;
  selection: Selection;
  /** First pin tapped while drawing a wire. */
  pending: Endpoint | null;
  /** A wire was asked for and has no start yet: the pins it can start from glow. */
  connecting: boolean;
  /** Slider value per sensor component id. */
  sensorValues: Record<string, number>;
  status: SimStatus;
  frame: Frame | null;
  serial: string;
  problem: SimProblem | null;

  init(
    slug: string,
    netlist: Netlist,
    code: string,
    sensorValues: Record<string, number>,
    boardless?: boolean,
  ): void;
  setCode(code: string): void;
  replaceNetlist(netlist: Netlist): void;
  select(selection: Selection): void;
  /** Tap a pin: start a wire, finish it on a second pin, or cancel on the same pin. */
  tapPin(end: Endpoint, typeOf: PinTypeOf): void;
  /** "Connect a wire": hold a wire at `from`, or with no start, light up where one can begin. */
  startWire(from?: Endpoint): void;
  cancelWire(): void;
  connect(a: Endpoint, b: Endpoint, typeOf: PinTypeOf): void;
  addPart(
    part: string,
    at: { x: number; y: number },
    props?: Record<string, number | string>,
  ): string;
  movePart(id: string, to: { x: number; y: number }): void;
  /** One setting of a part: a switch closed or open, a blown bulb replaced. */
  setPartProp(id: string, key: string, value: number | string): void;
  removePart(id: string): void;
  removeWire(index: number): void;
  setWireColor(index: number, color: WireColor): void;
  setSensorValue(id: string, value: number): void;

  setStatus(status: SimStatus): void;
  setFrame(frame: Frame): void;
  setProblem(problem: SimProblem | null): void;
  clearSerial(): void;
};

const sameEnd = (a: Endpoint, b: Endpoint) => a.c === b.c && a.pin === b.pin;

export const useWorkspace = create<WorkspaceState>()((set, get) => ({
  loadedFor: null,
  boardless: false,
  netlist: { board: "arduino-uno", components: [], wires: [] },
  code: "",
  selection: null,
  pending: null,
  connecting: false,
  sensorValues: {},
  status: "idle",
  frame: null,
  serial: "",
  problem: null,

  init: (slug, netlist, code, sensorValues, boardless = false) =>
    set({
      loadedFor: slug,
      boardless,
      netlist,
      code,
      sensorValues,
      selection: null,
      pending: null,
      connecting: false,
      status: "idle",
      frame: null,
      serial: "",
      problem: null,
    }),
  setCode: (code) => set({ code }),
  replaceNetlist: (netlist) => set({ netlist, selection: null, pending: null, connecting: false }),
  select: (selection) => set({ selection, pending: null, connecting: false }),

  tapPin: (end, typeOf) => {
    const { pending } = get();
    if (!pending) return set({ pending: end, selection: null, connecting: false });
    if (sameEnd(pending, end)) return set({ pending: null });
    get().connect(pending, end, typeOf);
  },
  startWire: (from) => set({ pending: from ?? null, connecting: !from, selection: null }),
  cancelWire: () => set({ pending: null, connecting: false }),
  connect: (a, b, typeOf) =>
    set((s) => {
      const netlist = addWire(s.netlist, a, b, defaultWireColor(a, b, typeOf));
      const index = netlist.wires.length - 1;
      const added = netlist !== s.netlist;
      return {
        netlist,
        pending: null,
        connecting: false,
        selection: added ? { kind: "wire", index } : s.selection,
      };
    }),

  addPart: (part, at, props = {}) => {
    const { netlist, id } = addComponent(get().netlist, part, at, props);
    set({ netlist, selection: { kind: "component", id }, pending: null, connecting: false });
    return id;
  },
  movePart: (id, to) => set((s) => ({ netlist: moveComponent(s.netlist, id, to) })),
  setPartProp: (id, key, value) => set((s) => ({ netlist: setProp(s.netlist, id, key, value) })),
  removePart: (id) =>
    set((s) => {
      const sensorValues = { ...s.sensorValues };
      delete sensorValues[id];
      return { netlist: removeComponent(s.netlist, id), sensorValues, selection: null };
    }),
  removeWire: (index) => set((s) => ({ netlist: removeWire(s.netlist, index), selection: null })),
  setWireColor: (index, color) => set((s) => ({ netlist: setWireColor(s.netlist, index, color) })),
  setSensorValue: (id, value) => set((s) => ({ sensorValues: { ...s.sensorValues, [id]: value } })),

  setStatus: (status) => set({ status }),
  setFrame: (frame) =>
    set((s) => {
      if (!frame.serial) return { frame };
      const serial = (s.serial + frame.serial).slice(-SERIAL_MAX_CHARS);
      return { frame, serial };
    }),
  setProblem: (problem) => set({ problem }),
  clearSerial: () => set({ serial: "" }),
}));
