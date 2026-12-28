"use client";

import { Maximize2, Minus, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  useMemo,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import {
  BOARD_ID,
  BOARD_PART,
  BOARD_POS,
  canvasBounds,
  layoutFor,
  originOf,
  pinPoint,
  wirePath,
  type Point,
} from "@/lib/canvas/layout";
import { SWITCH_CLOSED_IMAGE } from "@/lib/bench/parts";
import type { PinTypeOf } from "@/lib/netlist/edit";
import type { Endpoint, NetlistComponent } from "@/lib/netlist/schema";
import type { OutputState } from "@/lib/workspace/circuit";
import { useWorkspace } from "@/lib/workspace/store";
import type { WorkspacePart } from "@/lib/workspace/types";
import { BenchOverlay } from "./bench-overlay";
import { useGlow } from "./use-glow";

const GRID = 5;
const snap = (n: number) => Math.round(n / GRID) * GRID;
const ZOOMS = [1, 1.5, 2, 3];
/** Each LED colour's light. A red LED (and any other) keeps the interface's own LED colour. */
const LED_LIGHT: Record<string, string> = { green: "#7EE07A", yellow: "#FFD84A", blue: "#6AA8FF" };
const ledLight = (colour: unknown) => LED_LIGHT[String(colour)] ?? "var(--color-led-on)";
/** A torch bulb's warm light (the first-circuit bench). */
const BULB_LIGHT = "#FFE08A";
const isOn = (value: unknown) => Number(value) === 1;

/**
 * True on a touch screen, where a finger needs a bigger pin to hit than a mouse does.
 * MDN (read 2026-12-29): `pointer: coarse` is "the primary input mechanism includes a pointing
 * device of limited accuracy, such as a finger on a touchscreen".
 */
const COARSE = "(pointer: coarse)";
const watchCoarse = (changed: () => void) => {
  const query = window.matchMedia(COARSE);
  query.addEventListener("change", changed);
  return () => query.removeEventListener("change", changed);
};
const useCoarse = () =>
  useSyncExternalStore(
    watchCoarse,
    () => window.matchMedia(COARSE).matches,
    () => false,
  );

type Drag = {
  id: string;
  start: Point;
  origin: Point;
  moved: boolean;
  pointerId: number;
  /** The canvas size when the drag began: kept so the canvas doesn't jump under the finger. */
  bounds: ReturnType<typeof canvasBounds>;
};

export function CircuitCanvas({
  parts,
  outputs,
  typeOf,
  flow,
}: {
  parts: ReadonlyMap<string, WorkspacePart>;
  outputs: Record<string, OutputState>;
  typeOf: PinTypeOf;
  /** The first-circuit bench: the current in each wire (lib/bench), drawn as dots that move. */
  flow?: readonly number[];
}) {
  const t = useTranslations("workspace.canvas");
  const coarse = useCoarse();
  const netlist = useWorkspace((s) => s.netlist);
  const selection = useWorkspace((s) => s.selection);
  const pending = useWorkspace((s) => s.pending);
  // The first-circuit bench has no Uno: nothing is drawn for it and no room is kept.
  const boardless = useWorkspace((s) => s.boardless);
  const { select, tapPin, movePart, removePart, setPartProp } = useWorkspace.getState();
  /** A tap on a switch works it, as a finger would: closed becomes open and open closed. */
  const work = (c: NetlistComponent) => {
    if (parts.get(c.part)?.simModel === "switch") {
      setPartProp(c.id, "closed", isOn(c.props.closed) ? 0 : 1);
    }
  };
  // Where the wire being drawn can go, or where a new one can start: those pins glow.
  const glow = useGlow(parts);

  const [drag, setDrag] = useState<Drag | null>(null);
  const [pointer, setPointer] = useState<Point | null>(null);
  const [zoom, setZoom] = useState(1);

  const liveBounds = useMemo(() => canvasBounds(netlist, 40, !boardless), [netlist, boardless]);
  const bounds = drag?.bounds ?? liveBounds;

  /** Screen position → canvas units (the SVG scales with zoom and screen width). */
  const toCanvas = (e: { clientX: number; clientY: number; target: EventTarget }): Point | null => {
    const svg = e.target instanceof Element ? e.target.closest("svg") : null;
    const ctm = svg?.getScreenCTM();
    if (!ctm) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
    return { x: p.x, y: p.y };
  };

  const onPartPointerDown = (e: PointerEvent, c: NetlistComponent) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const p = toCanvas(e);
    if (!p) return;
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    setDrag({
      id: c.id,
      start: p,
      origin: originOf(c),
      moved: false,
      pointerId: e.pointerId,
      bounds: liveBounds,
    });
  };

  const onPointerMove = (e: PointerEvent) => {
    const p = toCanvas(e);
    if (!p) return;
    if (pending) setPointer(p);
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = p.x - drag.start.x;
    const dy = p.y - drag.start.y;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    if (!drag.moved) setDrag({ ...drag, moved: true });
    movePart(drag.id, { x: snap(drag.origin.x + dx), y: snap(drag.origin.y + dy) });
  };

  const onPointerUp = (e: PointerEvent) => {
    if (!drag || drag.pointerId !== e.pointerId) return;
    if (!drag.moved) {
      select({ kind: "component", id: drag.id });
      const tapped = netlist.components.find((c) => c.id === drag.id);
      if (tapped) work(tapped);
    }
    setDrag(null);
  };

  const onPartKey = (e: KeyboardEvent, c: NetlistComponent) => {
    const step = e.shiftKey ? 20 : GRID * 2;
    const o = originOf(c);
    const moves: Record<string, Point> = {
      ArrowLeft: { x: o.x - step, y: o.y },
      ArrowRight: { x: o.x + step, y: o.y },
      ArrowUp: { x: o.x, y: o.y - step },
      ArrowDown: { x: o.x, y: o.y + step },
    };
    const to = moves[e.key];
    if (to) {
      e.preventDefault();
      movePart(c.id, to);
      select({ kind: "component", id: c.id });
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      select({ kind: "component", id: c.id });
      work(c);
    } else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      removePart(c.id);
    }
  };

  // A finger's tap area. The bench's pins stand far apart, so there it can be generous; the
  // Uno's pins are 9.6 apart, so there it stops before the next pin.
  const reach = coarse ? (boardless ? 14 : 7) : 4.6;
  const dot = coarse && boardless ? 1.4 : 0;
  const pendingPoint = pending ? pinPoint(netlist, pending) : null;
  const isPending = (end: Endpoint) => pending?.c === end.c && pending.pin === end.pin;
  const guided = glow.pins.size > 0;

  const renderPins = (id: string, part: string, origin: Point) => {
    const layout = layoutFor(part);
    if (!layout) return null;
    const info = id === BOARD_ID ? undefined : parts.get(part);
    // Every place a pin can be tapped, including the Uno's extra GND pins.
    const spots = Object.entries(layout.pins).flatMap(([pin, at]) => [
      { pin, at, key: pin },
      ...(layout.alts?.[pin] ?? []).map((alt, i) => ({ pin, at: alt, key: `${pin}~${i}` })),
    ]);
    const shineOf = (pin: string) => glow.pins.get(`${id}.${pin}`);
    // Glowing pins are drawn last: their bigger tap area lies over their neighbours', so a tap
    // near a glowing pin is taken as meant for it.
    spots.sort((a, b) => Number(Boolean(shineOf(a.pin))) - Number(Boolean(shineOf(b.pin))));
    return spots.map(({ pin, at: [x, y], key }) => {
      const end = { c: id, pin };
      const label = info?.pins.find((p) => p.id === pin)?.label ?? pin;
      const active = isPending(end);
      const shine = active ? undefined : shineOf(pin);
      return (
        <g
          key={key}
          data-pin={key === pin ? `${id}.${pin}` : undefined}
          data-glow={shine}
          className="cursor-crosshair"
          onPointerDown={(e) => {
            e.stopPropagation();
            tapPin(end, typeOf);
            setPointer(toCanvas(e));
          }}
        >
          <title>{`${id} · ${label}`}</title>
          <circle
            cx={origin.x + x}
            cy={origin.y + y}
            r={shine ? Math.max(reach, 7.5) : reach}
            fill="transparent"
          />
          {/* The glow: a soft ring that breathes (and stays still for reduced motion). */}
          {shine && (
            <circle
              cx={origin.x + x}
              cy={origin.y + y}
              r={shine === "best" ? 9 : 6.5}
              className="origin-center animate-[pin-glow_1.4s_ease-in-out_infinite] fill-lime/40 [transform-box:fill-box] motion-reduce:animate-none"
              pointerEvents="none"
            />
          )}
          {/* With nothing to guide the wire, every pin grows a little, as before. */}
          <circle
            cx={origin.x + x}
            cy={origin.y + y}
            r={
              dot + (active || shine === "best" ? 4 : shine ? 3.2 : pending && !guided ? 2.8 : 2.2)
            }
            className={active || shine ? "fill-lime" : "fill-ws-text/70"}
            stroke={active || shine === "best" ? "var(--color-ws-bg)" : "none"}
            pointerEvents="none"
          />
        </g>
      );
    });
  };

  const board = layoutFor(BOARD_PART)!;

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div className="absolute end-2 top-2 z-10 flex gap-1">
        <IconButton
          label={t("zoomOut")}
          disabled={zoom === ZOOMS[0]}
          onClick={() => setZoom(ZOOMS[Math.max(0, ZOOMS.indexOf(zoom) - 1)]!)}
        >
          <Minus className="size-4" aria-hidden="true" />
        </IconButton>
        <IconButton label={t("fit")} disabled={zoom === 1} onClick={() => setZoom(1)}>
          <Maximize2 className="size-4" aria-hidden="true" />
        </IconButton>
        <IconButton
          label={t("zoomIn")}
          disabled={zoom === ZOOMS.at(-1)}
          onClick={() => setZoom(ZOOMS[Math.min(ZOOMS.length - 1, ZOOMS.indexOf(zoom) + 1)]!)}
        >
          <Plus className="size-4" aria-hidden="true" />
        </IconButton>
      </div>

      <div
        className="min-h-0 flex-1 overflow-auto rounded-input border border-ws-line bg-ws-bg"
        dir="ltr"
      >
        <svg
          data-circuit-canvas=""
          role="group"
          aria-label={t("label")}
          viewBox={`${bounds.x} ${bounds.y} ${bounds.w} ${bounds.h}`}
          style={{ width: `${zoom * 100}%`, minWidth: zoom > 1 ? `${zoom * 100}%` : undefined }}
          className="block h-auto touch-none select-none"
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onPointerDown={() => select(null)}
        >
          <defs>
            <pattern id="holes" width="19" height="19" patternUnits="userSpaceOnUse">
              <circle cx="9.5" cy="9.5" r="1.3" className="fill-ws-line" />
            </pattern>
          </defs>
          <rect x={bounds.x} y={bounds.y} width={bounds.w} height={bounds.h} fill="url(#holes)" />

          {/* The board */}
          {!boardless && (
            <image
              href="/parts/arduino-uno.svg"
              x={BOARD_POS.x}
              y={BOARD_POS.y}
              width={board.w}
              height={board.h}
            />
          )}

          {/* Parts */}
          {netlist.components.map((c) => {
            const layout = layoutFor(c.part);
            const info = parts.get(c.part);
            if (!layout || !info) return null;
            const o = originOf(c);
            const selected = selection?.kind === "component" && selection.id === c.id;
            const out = outputs[c.id];
            const light = info.simModel === "bulb" ? BULB_LIGHT : ledLight(c.props.color);
            // A closed switch has its own drawing: the lever down across the gap.
            const image =
              info.simModel === "switch" && isOn(c.props.closed) ? SWITCH_CLOSED_IMAGE : info.image;
            return (
              <g
                key={c.id}
                data-component={c.id}
                data-closed={info.simModel === "switch" ? isOn(c.props.closed) : undefined}
                role="button"
                tabIndex={0}
                aria-label={t("partLabel", { id: c.id, name: info.name })}
                aria-pressed={selected}
                className="cursor-grab outline-none focus-visible:[&>rect.focus]:stroke-focus"
                onPointerDown={(e) => onPartPointerDown(e, c)}
                onKeyDown={(e) => onPartKey(e, c)}
              >
                <rect
                  className="focus"
                  x={o.x - 5}
                  y={o.y - 5}
                  width={layout.w + 10}
                  height={layout.h + 10}
                  rx={6}
                  fill="transparent"
                  stroke={selected ? "var(--color-lime)" : "transparent"}
                  strokeWidth={1.5}
                  strokeDasharray={selected ? "4 3" : undefined}
                />
                <image href={image} x={o.x} y={o.y} width={layout.w} height={layout.h} />
                <BenchOverlay
                  id={c.id}
                  simModel={info.simModel}
                  layout={layout}
                  o={o}
                  out={out}
                  blown={isOn(c.props.blown)}
                />
                {out?.kind === "led" && out.brightness > 0 && layout.glow && (
                  <g pointerEvents="none" data-led-on={c.id}>
                    <circle
                      cx={o.x + layout.glow[0]}
                      cy={o.y + layout.glow[1]}
                      r={layout.glow[2] * 1.9}
                      fill={light}
                      opacity={0.22 * out.brightness}
                    />
                    <circle
                      cx={o.x + layout.glow[0]}
                      cy={o.y + layout.glow[1]}
                      r={layout.glow[2] * 0.8}
                      fill={light}
                      opacity={0.85 * out.brightness}
                    />
                  </g>
                )}
                {out?.kind === "fan" && layout.spin && (
                  // A running fan: a blur over the drawn propeller, with streaks that go round.
                  <g pointerEvents="none" data-fan-on={c.id}>
                    <circle
                      cx={o.x + layout.spin[0]}
                      cy={o.y + layout.spin[1]}
                      r={layout.spin[2]}
                      fill="#f5a623"
                      opacity={0.7}
                    />
                    <g
                      className="animate-spin motion-reduce:animate-none"
                      style={{
                        transformOrigin: `${o.x + layout.spin[0]}px ${o.y + layout.spin[1]}px`,
                        animationDuration: `${(0.45 / Math.max(0.2, Math.abs(out.speed))).toFixed(2)}s`,
                        animationDirection: out.speed < 0 ? "reverse" : "normal",
                      }}
                    >
                      {[0, 120, 240].map((turn) => (
                        <line
                          key={turn}
                          x1={o.x + layout.spin![0]}
                          y1={o.y + layout.spin![1]}
                          x2={o.x + layout.spin![0]}
                          y2={o.y + layout.spin![1] - layout.spin![2] * 0.9}
                          transform={`rotate(${turn} ${o.x + layout.spin![0]} ${o.y + layout.spin![1]})`}
                          stroke="#fff3d6"
                          strokeWidth={5}
                          strokeLinecap="round"
                          opacity={0.8}
                        />
                      ))}
                    </g>
                  </g>
                )}
                {out?.kind === "buzzer" && (
                  <g
                    pointerEvents="none"
                    data-buzzer-on={c.id}
                    className="stroke-lime"
                    fill="none"
                    strokeWidth={2}
                  >
                    <path d={`M${o.x + layout.w + 6} ${o.y + 22} q6 8 0 16`} />
                    <path d={`M${o.x + layout.w + 12} ${o.y + 16} q10 14 0 28`} />
                    <text
                      x={o.x + layout.w + 4}
                      y={o.y + 60}
                      className="fill-lime stroke-none font-mono"
                      fontSize={10}
                    >
                      {out.hz} Hz
                    </text>
                  </g>
                )}
                <text
                  x={o.x}
                  y={o.y + layout.h + 13}
                  className="fill-ws-muted font-mono"
                  fontSize={10}
                  pointerEvents="none"
                >
                  {c.id}
                </text>
              </g>
            );
          })}

          {/* Wires */}
          {netlist.wires.map((w, i) => {
            const d = wirePath(netlist, w.from, w.to);
            if (!d) return null;
            const selected = selection?.kind === "wire" && selection.index === i;
            return (
              <g
                key={i}
                data-wire={`${w.from.c}.${w.from.pin}-${w.to.c}.${w.to.pin}`}
                className="cursor-pointer"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  select({ kind: "wire", index: i });
                }}
              >
                <path d={d} fill="none" stroke="transparent" strokeWidth={12} />
                {selected && (
                  <path
                    d={d}
                    fill="none"
                    stroke="var(--color-ws-text)"
                    strokeWidth={6}
                    opacity={0.35}
                  />
                )}
                <path
                  d={d}
                  fill="none"
                  stroke={`var(--color-wire-${w.color})`}
                  strokeWidth={selected ? 3.4 : 2.6}
                  strokeLinecap="round"
                  pointerEvents="none"
                />
                {/* Current in this wire: dots run along it, the way it flows (out of the cell's
                    plus), faster for more current. Still dots for reduced motion. */}
                {flow?.[i] ? (
                  <path
                    d={d}
                    data-flow={flow[i] > 0 ? "forward" : "back"}
                    fill="none"
                    stroke="var(--color-lime)"
                    strokeWidth={4}
                    strokeLinecap="round"
                    strokeDasharray="0.1 9.9"
                    pointerEvents="none"
                    className="animate-[tread_0.5s_linear_infinite] motion-reduce:animate-none"
                    style={{
                      animationDuration: `${Math.min(1.6, Math.max(0.25, 0.12 / Math.abs(flow[i])))}s`,
                      animationDirection: flow[i] > 0 ? "normal" : "reverse",
                    }}
                  />
                ) : null}
              </g>
            );
          })}

          {/* Pins on top, so they can always be tapped */}
          {!boardless && renderPins(BOARD_ID, BOARD_PART, BOARD_POS)}
          {netlist.components.map((c) => (
            <g key={c.id}>{renderPins(c.id, c.part, originOf(c))}</g>
          ))}

          {pendingPoint && pointer && (
            <line
              x1={pendingPoint.x}
              y1={pendingPoint.y}
              x2={pointer.x}
              y2={pointer.y}
              stroke="var(--color-lime)"
              strokeWidth={2}
              strokeDasharray="5 4"
              pointerEvents="none"
            />
          )}
        </svg>
      </div>
    </div>
  );
}

export function IconButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="grid size-11 place-items-center rounded-input border border-ws-line bg-ws-panel-2 text-ws-text hover:bg-ws-line disabled:opacity-40"
    >
      {children}
    </button>
  );
}
