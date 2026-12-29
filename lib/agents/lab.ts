// Applies the AI's lab changes in the browser. Pure and Zod-free, so client code can import it.
// The server has already checked each change (lib/agents/tools.ts) before streaming it.
import { addWire, removeComponent, removeWire } from "@/lib/netlist/edit";
import { BOARD_ID } from "@/lib/netlist/graph";
import type { Endpoint, Netlist } from "@/lib/netlist/schema";
import type { LabChange } from "./run-schema";

/** After 3 AI fixes, a mentor helps (brief §5). Shared by the server and the lab. */
export const MAX_FIX_ATTEMPTS = 3;

const same = (a: Endpoint, b: Endpoint) => a.c === b.c && a.pin === b.pin;

export type LabState = { netlist: Netlist; code: string };

export function applyLabChange(state: LabState, change: LabChange): LabState {
  const { netlist } = state;
  switch (change.op) {
    case "addPart":
      if (netlist.components.some((c) => c.id === change.component.id)) return state;
      return {
        ...state,
        netlist: { ...netlist, components: [...netlist.components, change.component] },
      };
    case "addWire": {
      // The student may have undone a part while the AI was still building: a wire to a part
      // that is no longer on the bench is skipped, not left hanging.
      const there = (e: Endpoint) =>
        e.c === BOARD_ID || netlist.components.some((c) => c.id === e.c);
      if (!there(change.wire.from) || !there(change.wire.to)) return state;
      return {
        ...state,
        netlist: addWire(netlist, change.wire.from, change.wire.to, change.wire.color),
      };
    }
    case "removeWire": {
      const index = netlist.wires.findIndex(
        (w) =>
          (same(w.from, change.from) && same(w.to, change.to)) ||
          (same(w.from, change.to) && same(w.to, change.from)),
      );
      return index < 0 ? state : { ...state, netlist: removeWire(netlist, index) };
    }
    case "removePart":
      return { ...state, netlist: removeComponent(netlist, change.id) };
    case "setCode":
      return { ...state, code: change.code };
  }
}
