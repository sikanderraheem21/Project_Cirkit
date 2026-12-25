"use client";

import { Grid2x2, Maximize2, Minus, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { originOf } from "@/lib/canvas/layout";
import { pickTier } from "@/lib/canvas3d/pipeline";
import { LabScene, type LabTheme } from "@/lib/canvas3d/scene";
import type { PinTypeOf } from "@/lib/netlist/edit";
import type { OutputState } from "@/lib/workspace/circuit";
import { useWorkspace } from "@/lib/workspace/store";
import type { WorkspacePart } from "@/lib/workspace/types";
import { IconButton } from "./circuit-canvas";

const LABEL =
  "absolute start-0 top-0 rounded-sm bg-ws-bg/70 px-1 font-mono text-[10px] whitespace-nowrap";
const PIN_TAG = `${LABEL} z-10 border border-lime bg-ws-bg text-xs text-ws-text`;
const ARROWS = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"] as const;
type Arrow = (typeof ARROWS)[number];
const isArrow = (key: string): key is Arrow => (ARROWS as readonly string[]).includes(key);

/** The scene's colours come from the design tokens, so 2D and 3D always match. */
function readTheme(el: Element): LabTheme {
  const css = getComputedStyle(el);
  const token = (name: string) => css.getPropertyValue(`--color-${name}`).trim();
  return {
    bg: token("ws-bg"),
    desk: token("ws-panel-2"),
    dot: token("ws-line"),
    lime: token("lime"),
    pin: token("ws-text"),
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

/**
 * `?gfx=high` or `?gfx=low` on the page's address forces how rich the picture is; without it the
 * scene chooses by the device.
 */
function readQuality(): "high" | "low" | "auto" {
  const asked = new URLSearchParams(window.location.search).get("gfx");
  return asked === "high" || asked === "low" ? asked : "auto";
}

/**
 * Whether this device should build the 3D view ahead of time, hidden behind 2D, so that opening
 * it is instant. Only where the full picture runs (a laptop or desktop): its many shaders are
 * the long wait, and there is memory and time to spare. A phone builds it when it is opened.
 */
export function buildsAhead(): boolean {
  const asked = readQuality();
  return (asked === "auto" ? pickTier() : asked) === "high";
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
 * The circuit in 3D: the same parts, wires and simulator output as the 2D canvas, and the same
 * ways to change it. Drag a part to move it, tap two pins to add a wire, drag the desk to look
 * around. Every change goes through the same store as 2D, so the two views never disagree.
 */
export function Lab3D({
  parts,
  outputs,
  pin13 = 0,
  typeOf,
  shown = true,
}: {
  parts: ReadonlyMap<string, WorkspacePart>;
  outputs: Record<string, OutputState>;
  /** How much of the time pin 13 is high (0 to 1): the Uno's own "L" light follows it. */
  pin13?: number;
  typeOf: PinTypeOf;
  /** False while the view is built ahead of time behind 2D: it is kept ready, not animated. */
  shown?: boolean;
}) {
  const t = useTranslations("workspace.canvas");
  const netlist = useWorkspace((s) => s.netlist);
  const selection = useWorkspace((s) => s.selection);
  const pending = useWorkspace((s) => s.pending);
  const sensorValues = useWorkspace((s) => s.sensorValues);

  const frame = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const labels = useRef<HTMLDivElement>(null);
  const scene = useRef<LabScene | null>(null);
  // The scene is made once, so what it calls back into reads the newest props from here.
  const latest = useRef({ parts, typeOf });
  const [supported, setSupported] = useState(hasWebGL);

  useEffect(() => {
    latest.current = { parts, typeOf };
  }, [parts, typeOf]);

  useEffect(() => {
    if (!frame.current || !canvas.current || !labels.current) return;
    const store = useWorkspace.getState;
    let lab: LabScene;
    try {
      lab = new LabScene(canvas.current, labels.current, readTheme(canvas.current), {
        reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
        quality: readQuality(),
        labelClass: `${LABEL} text-ws-muted`,
        activeLabelClass: `${LABEL} text-lime`,
        pinTagClass: PIN_TAG,
        onPick: (picked) => store().select(picked),
        onPin: (end) => store().tapPin(end, latest.current.typeOf),
        onMove: (id, to) => store().movePart(id, to),
        pinLabel: (end) => {
          const part = store().netlist.components.find((c) => c.id === end.c)?.part;
          const pin = part && latest.current.parts.get(part)?.pins.find((p) => p.id === end.pin);
          return `${end.c} · ${pin ? pin.label : end.pin}`;
        },
      });
    } catch (error) {
      // Say why in the console: "no WebGL" and "our own mistake" look the same to a student.
      console.warn("The 3D view could not start.", error);
      queueMicrotask(() => setSupported(false));
      return;
    }
    scene.current = lab;
    // The Uno's TX light blinks when the program prints: a simulator frame with text in it.
    const unsubscribe = useWorkspace.subscribe((s, before) => {
      if (s.frame !== before.frame && s.frame?.serial) lab.blinkBoard();
    });
    const observer = new ResizeObserver(([entry]) => {
      if (entry) lab.resize(entry.contentRect.width, entry.contentRect.height);
    });
    observer.observe(frame.current);
    return () => {
      observer.disconnect();
      unsubscribe();
      lab.dispose();
      scene.current = null;
    };
  }, []);

  useEffect(() => {
    scene.current?.setShown(shown);
  }, [shown]);
  useEffect(() => {
    void scene.current?.setCircuit(netlist, parts);
  }, [netlist, parts]);
  useEffect(() => {
    scene.current?.setOutputs(outputs);
  }, [outputs]);
  useEffect(() => {
    scene.current?.setBoardLight(pin13);
  }, [pin13]);
  useEffect(() => {
    scene.current?.setValues(sensorValues);
  }, [sensorValues]);
  useEffect(() => {
    scene.current?.setSelection(selection);
  }, [selection]);
  useEffect(() => {
    scene.current?.setPending(pending);
  }, [pending]);

  /** The same keys as the 2D canvas for a chosen part; with nothing chosen, arrows turn the view. */
  const onKey = (e: KeyboardEvent) => {
    const lab = scene.current;
    if (!lab) return;
    const { select, cancelWire, movePart, removePart, removeWire } = useWorkspace.getState();
    const chosen =
      selection?.kind === "component"
        ? netlist.components.find((c) => c.id === selection.id)
        : undefined;
    if (isArrow(e.key) && chosen) {
      const step = e.shiftKey ? 20 : 10;
      const way = lab.screenStep(e.key);
      const o = originOf(chosen);
      movePart(chosen.id, { x: o.x + way.x * step, y: o.y + way.y * step });
    } else if (isArrow(e.key)) {
      const turn = e.shiftKey ? 0.4 : 0.15;
      if (e.key === "ArrowLeft") lab.turn(-turn, 0);
      else if (e.key === "ArrowRight") lab.turn(turn, 0);
      else lab.turn(0, e.key === "ArrowUp" ? -turn / 2 : turn / 2);
    } else if ((e.key === "Delete" || e.key === "Backspace") && selection) {
      if (selection.kind === "component") removePart(selection.id);
      else removeWire(selection.index);
    } else if (e.key === "Enter" || e.key === " ") {
      // Step through the parts, so a keyboard can choose one without a pointer.
      const ids = netlist.components.map((c) => c.id);
      const next = ids[(ids.indexOf(chosen?.id ?? "") + 1) % ids.length];
      if (next) select({ kind: "component", id: next });
    } else if (e.key === "Escape") {
      cancelWire();
      select(null);
    } else if ((e.key === "f" || e.key === "F") && chosen) {
      // The keyboard's double tap: go close to the chosen part.
      lab.focusOn(chosen.id);
    } else if (e.key === "+" || e.key === "=") lab.zoomBy(0.8);
    else if (e.key === "-") lab.zoomBy(1.25);
    else if (e.key === "0" || e.key === "Home") lab.resetView();
    else return;
    e.preventDefault();
  };

  return (
    // On a phone the page scrolls, so the view needs a height of its own. On a wide screen the lab
    // has a fixed height and the view takes what is left, like the 2D canvas, so it never pushes
    // the bar above it out of shape.
    <div className="relative flex min-h-96 flex-1 flex-col lg:min-h-0">
      {supported && (
        <div className="absolute end-2 top-2 z-10 flex gap-1">
          <IconButton label={t("viewAbove")} onClick={() => scene.current?.viewFromAbove()}>
            <Grid2x2 className="size-4" aria-hidden="true" />
          </IconButton>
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
              role="application"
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
