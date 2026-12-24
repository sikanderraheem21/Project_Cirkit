"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";
import type { CompileResponse } from "@/lib/compile/schema";
import type { Binding } from "@/lib/netlist/bindings";
import { createSimBridge, type SimBridge } from "@/lib/sim/bridge";
import { analogInputs } from "@/lib/workspace/circuit";
import { useWorkspace } from "@/lib/workspace/store";
import { unlockAudio } from "./use-buzzer";

/** Our own API; its shape is fixed by lib/compile/schema.ts, so a light check is enough here. */
function isCompileResponse(v: unknown): v is CompileResponse {
  return typeof v === "object" && v !== null && "ok" in v && "diagnostics" in v;
}

/**
 * Compiles the code (once per code version), runs it in the simulator worker and keeps the
 * sensor sliders flowing into the analog pins while it runs.
 */
export function useSimulation(code: string, bindings: Binding[]) {
  const bridge = useRef<SimBridge | null>(null);
  const hex = useRef<{ code: string; hex: string } | null>(null);
  const sensorValues = useWorkspace((s) => s.sensorValues);
  const inputs = useMemo(() => analogInputs(bindings, sensorValues), [bindings, sensorValues]);
  const latestInputs = useRef(inputs);

  useEffect(() => {
    latestInputs.current = inputs;
    const b = bridge.current;
    if (!b) return;
    for (const [pin, value] of Object.entries(inputs)) b.setAnalog(pin, value);
  }, [inputs]);

  useEffect(
    () => () => {
      bridge.current?.terminate();
      bridge.current = null;
    },
    [],
  );

  const run = useCallback(async () => {
    const { setStatus, setProblem, setFrame } = useWorkspace.getState();
    unlockAudio();
    setProblem(null);

    if (hex.current?.code !== code) {
      setStatus("compiling");
      let body: unknown;
      try {
        const res = await fetch("/api/compile", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ source: code }),
        });
        body = await res.json();
      } catch {
        body = null;
      }
      if (!isCompileResponse(body)) {
        setProblem({ kind: "offline" });
        setStatus("idle");
        return;
      }
      if (!body.ok) {
        setProblem(
          body.reason === "compile-error" || body.reason === "invalid"
            ? { kind: "compile", diagnostics: body.diagnostics }
            : body.reason === "busy"
              ? { kind: "busy" }
              : { kind: "offline" },
        );
        setStatus("idle");
        return;
      }
      hex.current = { code, hex: body.hex };
    }

    bridge.current ??= createSimBridge({
      onFrame: (frame) => setFrame(frame),
      onError: (message) => {
        setProblem({ kind: "crash", message });
        setStatus("paused");
      },
    });
    const b = bridge.current;
    useWorkspace.getState().clearSerial();
    b.load(hex.current.hex);
    for (const [pin, value] of Object.entries(latestInputs.current)) b.setAnalog(pin, value);
    b.start();
    setStatus("running");
  }, [code]);

  const stop = useCallback(() => {
    bridge.current?.pause();
    useWorkspace.getState().setStatus("paused");
  }, []);

  return { run, stop, inputs };
}
