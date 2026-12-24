"use client";

import { Maximize2, Minus, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { LabScene, type LabTheme } from "@/lib/canvas3d/scene";
import type { OutputState } from "@/lib/workspace/circuit";
import { useWorkspace } from "@/lib/workspace/store";
import type { WorkspacePart } from "@/lib/workspace/types";
import { IconButton } from "./circuit-canvas";

const LABEL =
  "absolute start-0 top-0 rounded-sm bg-ws-bg/70 px-1 font-mono text-[10px] whitespace-nowrap";

/** The scene's colours come from the design tokens, so 2D and 3D always match. */
function readTheme(el: Element): LabTheme {
  const css = getComputedStyle(el);
  const token = (name: string) => css.getPropertyValue(`--color-${name}`).trim();
  return {
    bg: token("ws-bg"),
    desk: token("ws-panel-2"),
    dot: token("ws-line"),
    lime: token("lime"),
    ledOn: token("led-on"),
    ledOff: token("led-off"),
    wire: {
      signal: token("wire-signal"),
      power: token("wire-power"),
      data: token("wire-data"),
      analog: token("wire-analog"),
      ground: token("wire-ground"),
    },
  };
}

/** three.js needs WebGL 2. Old or locked-down devices may not have it. */
function hasWebGL(): boolean {
  try {
    return document.createElement("canvas").getContext("webgl2") !== null;
  } catch {
    return false;
  }
}

/**
 * The circuit in 3D: the same parts, wires and simulator output as the 2D canvas, to look at
 * from any side. Editing stays in 2D; here a tap selects a part or a wire.
 */
export function Lab3D({
  parts,
  outputs,
}: {
  parts: ReadonlyMap<string, WorkspacePart>;
  outputs: Record<string, OutputState>;
}) {
  const t = useTranslations("workspace.canvas");
  const netlist = useWorkspace((s) => s.netlist);
  const selection = useWorkspace((s) => s.selection);

  const frame = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const labels = useRef<HTMLDivElement>(null);
  const scene = useRef<LabScene | null>(null);
  const [supported, setSupported] = useState(hasWebGL);

  useEffect(() => {
    if (!frame.current || !canvas.current || !labels.current) return;
    let lab: LabScene;
    try {
      lab = new LabScene(canvas.current, labels.current, readTheme(canvas.current), {
        reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
        labelClass: `${LABEL} text-ws-muted`,
        activeLabelClass: `${LABEL} text-lime`,
        onPick: (picked) => useWorkspace.getState().select(picked),
      });
    } catch {
      queueMicrotask(() => setSupported(false));
      return;
    }
    scene.current = lab;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) lab.resize(entry.contentRect.width, entry.contentRect.height);
    });
    observer.observe(frame.current);
    return () => {
      observer.disconnect();
      lab.dispose();
      scene.current = null;
    };
  }, []);

  useEffect(() => {
    void scene.current?.setCircuit(netlist, parts);
  }, [netlist, parts]);
  useEffect(() => {
    scene.current?.setOutputs(outputs);
  }, [outputs]);
  useEffect(() => {
    scene.current?.setSelection(selection);
  }, [selection]);

  const onKey = (e: KeyboardEvent) => {
    const lab = scene.current;
    if (!lab) return;
    const step = e.shiftKey ? 0.4 : 0.15;
    if (e.key === "ArrowLeft") lab.turn(-step, 0);
    else if (e.key === "ArrowRight") lab.turn(step, 0);
    else if (e.key === "ArrowUp") lab.turn(0, -step / 2);
    else if (e.key === "ArrowDown") lab.turn(0, step / 2);
    else if (e.key === "+" || e.key === "=") lab.zoomBy(0.8);
    else if (e.key === "-") lab.zoomBy(1.25);
    else if (e.key === "0" || e.key === "Home") lab.resetView();
    else return;
    e.preventDefault();
  };

  return (
    <div className="relative flex min-h-96 flex-1 flex-col">
      {supported && (
        <div className="absolute end-2 top-2 z-10 flex gap-1">
          <IconButton label={t("zoomOut")} onClick={() => scene.current?.zoomBy(1.25)}>
            <Minus className="size-4" aria-hidden="true" />
          </IconButton>
          <IconButton label={t("fit")} onClick={() => scene.current?.resetView()}>
            <Maximize2 className="size-4" aria-hidden="true" />
          </IconButton>
          <IconButton label={t("zoomIn")} onClick={() => scene.current?.zoomBy(0.8)}>
            <Plus className="size-4" aria-hidden="true" />
          </IconButton>
        </div>
      )}
      <div
        ref={frame}
        dir="ltr"
        className="relative min-h-0 flex-1 overflow-hidden rounded-input border border-ws-line bg-ws-bg"
      >
        {supported ? (
          <>
            <canvas
              ref={canvas}
              data-lab-3d
              role="img"
              aria-label={t("label3d")}
              tabIndex={0}
              onKeyDown={onKey}
              className="absolute inset-0 block size-full cursor-grab touch-none outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-inset active:cursor-grabbing"
            />
            <div
              ref={labels}
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 overflow-hidden"
            />
          </>
        ) : (
          <p role="status" className="p-4 text-sm text-ws-muted">
            {t("unsupported3d")}
          </p>
        )}
      </div>
    </div>
  );
}
