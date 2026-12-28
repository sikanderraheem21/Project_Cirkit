"use client";

import { useMemo } from "react";
import { useWorkspace } from "@/lib/workspace/store";
import { glowFor, type Glow } from "@/lib/workspace/targets";
import type { WorkspacePart } from "@/lib/workspace/types";

/**
 * The pins that glow right now, the same in 2D and in 3D: where the wire being drawn can go, or
 * where a new wire can start (lib/workspace/targets.ts).
 */
export function useGlow(parts: ReadonlyMap<string, WorkspacePart>): Glow {
  const netlist = useWorkspace((s) => s.netlist);
  const pending = useWorkspace((s) => s.pending);
  const connecting = useWorkspace((s) => s.connecting);
  const boardless = useWorkspace((s) => s.boardless);
  const selected = useWorkspace((s) => (s.selection?.kind === "component" ? s.selection.id : null));
  return useMemo(
    () => glowFor(netlist, (slug) => parts.get(slug), { pending, connecting, selected, boardless }),
    [netlist, parts, pending, connecting, selected, boardless],
  );
}
