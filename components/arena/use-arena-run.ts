"use client";

import { useCallback, useEffect, useRef } from "react";
import { createArenaBridge, type ArenaBridge, type ArenaCustom } from "@/lib/arena/bridge";
import type { Machine, Sticks } from "@/lib/arena/machines";
import { useArena, type ArenaProblem } from "@/lib/arena/store";
import type { CompileResponse } from "@/lib/compile/schema";

/** Our own API; its shape is fixed by lib/compile/schema.ts, so a light check is enough here. */
function isCompileResponse(v: unknown): v is CompileResponse {
  return typeof v === "object" && v !== null && "ok" in v && "diagnostics" in v;
}

/** The same every time, so a match plays out the same way twice and a fix can be compared. */
const SEED = 1;

async function build(source: string): Promise<{ hex: string } | ArenaProblem> {
  let body: unknown;
  try {
    const res = await fetch("/api/compile", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ source }),
    });
    body = await res.json();
  } catch {
    body = null;
  }
  if (!isCompileResponse(body)) return { kind: "offline" };
  if (body.ok) return { hex: body.hex };
  if (body.reason === "compile-error" || body.reason === "invalid")
    return { kind: "compile", diagnostics: body.diagnostics };
  return body.reason === "busy" ? { kind: "busy" } : { kind: "offline" };
}

/**
 * Builds the student's program (and the rival's, for sumo), then runs them in the arena worker.
 * The program is read from the store when Run is pressed, so a fix the helper has just put in
 * the editor is the one that runs.
 */
export function useArenaRun(machine: Machine, rivalCode: string | null) {
  const bridge = useRef<ArenaBridge | null>(null);
  // Programs already built this visit, by their source.
  const built = useRef(new Map<string, string>());
  const sticks = useRef<Sticks | null>(null);
  const wind = useRef<[number, number]>([0, 0]);

  useEffect(
    () => () => {
      bridge.current?.terminate();
      bridge.current = null;
    },
    [],
  );

  /**
   * `custom` is the lab's robot: its wiring, and a shorter match. Answers whether the run began.
   */
  const run = useCallback(
    async (custom?: ArenaCustom): Promise<boolean> => {
      const { code, setStatus, setProblem, begin, applyFrame } = useArena.getState();
      setProblem(null);
      setStatus("compiling");
      const hex: string[] = [];
      // The student's program first: a mistake in it is the one worth showing.
      for (const source of rivalCode === null ? [code] : [code, rivalCode]) {
        let ready = built.current.get(source);
        if (ready === undefined) {
          const result = await build(source);
          if (!("hex" in result)) {
            setProblem(result);
            setStatus("idle");
            return false;
          }
          built.current.set(source, (ready = result.hex));
        }
        hex.push(ready);
      }

      bridge.current ??= createArenaBridge({
        onFrame: applyFrame,
        onError: (message) => {
          const s = useArena.getState();
          s.setProblem({ kind: "crash", message });
          s.setStatus("idle");
        },
      });
      const b = bridge.current;
      begin();
      if (sticks.current) b.sticks(sticks.current);
      b.wind(...wind.current);
      b.load(machine, hex, SEED, useArena.getState().runs, custom);
      b.start();
      setStatus("running");
      return true;
    },
    [machine, rivalCode],
  );

  const stop = useCallback(() => {
    bridge.current?.pause();
    useArena.getState().setStatus("idle");
  }, []);

  const setSticks = useCallback((next: Sticks) => {
    sticks.current = next;
    bridge.current?.sticks(next);
  }, []);
  const setWind = useCallback((x: number, y: number) => {
    wind.current = [x, y];
    bridge.current?.wind(x, y);
  }, []);
  const gust = useCallback(() => bridge.current?.gust(), []);

  return { run, stop, setSticks, setWind, gust };
}
