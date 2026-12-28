"use client";

import { Maximize2, Minus, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import type { NetlistComponent } from "@/lib/netlist/schema";
import { buildBenchDiagram } from "@/lib/schematic/bench";
import { buildDiagram, type Diagram, type Dir, type Pt } from "@/lib/schematic/layout";
import { SYMBOL_W, type BlockIcon, type SymbolKind } from "@/lib/schematic/symbols";
import type { OutputState } from "@/lib/workspace/circuit";
import { readingText } from "@/lib/bench/outputs";
import { ohmsLabel } from "@/lib/workspace/ohms";
import { useWorkspace } from "@/lib/workspace/store";
import type { WorkspacePart } from "@/lib/workspace/types";
import { IconButton } from "./circuit-canvas";

const ZOOMS = [1, 1.5, 2, 3];
const LINE = "stroke-ws-text";
const path = (points: Pt[]) => points.map((p, i) => `${i ? "L" : "M"}${p.x} ${p.y}`).join(" ");

/**
 * The circuit as a circuit diagram with IEC symbols, laid out tidily from the same netlist as 2D
 * and 3D (lib/schematic). It only shows the circuit: tapping a part selects it in every view, and
 * changes are made in 2D or 3D.
 */
export function CircuitDiagram({
  parts,
  outputs,
}: {
  parts: ReadonlyMap<string, WorkspacePart>;
  outputs: Record<string, OutputState>;
}) {
  const t = useTranslations("workspace.diagram");
  const tc = useTranslations("workspace.canvas");
  const netlist = useWorkspace((s) => s.netlist);
  const selection = useWorkspace((s) => s.selection);
  // The first-circuit bench has no Uno: its diagram is laid out as the bench is (lib/bench).
  const boardless = useWorkspace((s) => s.boardless);
  const { select } = useWorkspace.getState();
  const [zoom, setZoom] = useState(1);

  const diagram: Diagram = useMemo(
    () =>
      boardless
        ? buildBenchDiagram(netlist)
        : buildDiagram(netlist, (slug) => parts.get(slug)?.pins),
    [netlist, parts, boardless],
  );
  const byId = useMemo(
    () => new Map<string, NetlistComponent>(netlist.components.map((c) => [c.id, c])),
    [netlist],
  );
  const { bounds } = diagram;
  const selectedId = selection?.kind === "component" ? selection.id : null;

  /** A part on the diagram: tapping or Enter selects it, in every view. */
  const partProps = (id: string, part: string) => ({
    "data-component": id,
    role: "button",
    tabIndex: 0,
    "aria-label": t("partLabel", { id, name: parts.get(part)?.name ?? part }),
    "aria-pressed": selectedId === id,
    className: "cursor-pointer outline-none focus-visible:[&>.focus]:stroke-focus",
    onClick: (e: MouseEvent) => {
      e.stopPropagation();
      select({ kind: "component", id });
    },
    onKeyDown: (e: KeyboardEvent) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      e.preventDefault();
      select({ kind: "component", id });
    },
  });

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div className="absolute end-2 top-2 z-10 flex gap-1">
        <IconButton
          label={tc("zoomOut")}
          disabled={zoom === ZOOMS[0]}
          onClick={() => setZoom(ZOOMS[Math.max(0, ZOOMS.indexOf(zoom) - 1)]!)}
        >
          <Minus className="size-4" aria-hidden="true" />
        </IconButton>
        <IconButton label={tc("fit")} disabled={zoom === 1} onClick={() => setZoom(1)}>
          <Maximize2 className="size-4" aria-hidden="true" />
        </IconButton>
        <IconButton
          label={tc("zoomIn")}
          disabled={zoom === ZOOMS.at(-1)}
          onClick={() => setZoom(ZOOMS[Math.min(ZOOMS.length - 1, ZOOMS.indexOf(zoom) + 1)]!)}
        >
          <Plus className="size-4" aria-hidden="true" />
        </IconButton>
      </div>

      {/* Circuit diagrams read left to right in every language. The band at the top keeps the
          zoom buttons off the drawing. */}
      <div
        className="min-h-0 flex-1 overflow-auto rounded-input border border-ws-line bg-ws-bg pt-14"
        dir="ltr"
      >
        <svg
          data-circuit-diagram=""
          role="group"
          aria-label={t("label")}
          viewBox={`${bounds.x} ${bounds.y} ${bounds.w} ${bounds.h}`}
          style={{ width: `${zoom * 100}%`, minWidth: zoom > 1 ? `${zoom * 100}%` : undefined }}
          className="block h-auto select-none"
          onClick={() => select(null)}
        >
          <defs>
            <pattern id="diagram-grid" width="10" height="10" patternUnits="userSpaceOnUse">
              <path d="M10 0H0V10" fill="none" className="stroke-ws-line/40" strokeWidth={0.5} />
            </pattern>
          </defs>
          <rect
            x={bounds.x}
            y={bounds.y}
            width={bounds.w}
            height={bounds.h}
            fill="url(#diagram-grid)"
          />

          <g fill="none" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
            {diagram.wires.map((w, i) => (
              <path key={i} d={path(w)} className={LINE} />
            ))}
          </g>
          {diagram.junctions.map((j, i) => (
            <circle key={i} cx={j.x} cy={j.y} r={2.4} className="fill-ws-text" />
          ))}
          {diagram.powers.map((p, i) => (
            <PowerSymbol key={i} at={p.at} dir={p.dir} label={p.label} />
          ))}
          {diagram.grounds.map((g, i) => (
            <GroundSymbol key={i} at={g.at} dir={g.dir} />
          ))}
          {diagram.tags.map((tag, i) => (
            <NameTag key={i} at={tag.at} dir={tag.dir} text={tag.text} />
          ))}

          {diagram.board.w > 0 && (
            <Board diagram={diagram} name={parts.get("arduino-uno")?.name ?? "Arduino Uno"} />
          )}

          {diagram.blocks.map((b) => {
            const selected = selectedId === b.id;
            const right = b.side === "right";
            const name = parts.get(b.part)?.name ?? b.part;
            return (
              <g key={b.id} {...partProps(b.id, b.part)}>
                <rect
                  className="focus"
                  x={b.x - 6}
                  y={b.y - 20}
                  width={b.w + 12}
                  height={b.h + 26}
                  rx={6}
                  fill="transparent"
                  stroke={selected ? "var(--color-lime)" : "transparent"}
                  strokeDasharray={selected ? "4 3" : undefined}
                />
                <title>{`${b.id} · ${name}`}</title>
                <text
                  x={right ? b.x : b.x + b.w}
                  y={b.y - 7}
                  textAnchor={right ? "start" : "end"}
                  className="fill-ws-muted text-[8px]"
                >
                  {name}
                </text>
                <rect
                  x={b.x}
                  y={b.y}
                  width={b.w}
                  height={b.h}
                  rx={4}
                  strokeWidth={1.5}
                  className={`fill-ws-panel-2 ${selected ? "stroke-lime" : "stroke-ws-text/70"}`}
                />
                {b.pins.map((p) => (
                  <g key={p.pin}>
                    <path d={path([p.edge, p.at])} strokeWidth={1.5} className={LINE} />
                    <text
                      x={p.edge.x + (right ? 5 : -5)}
                      y={p.edge.y + 2.5}
                      textAnchor={right ? "start" : "end"}
                      className="fill-ws-muted font-mono text-[7px]"
                    >
                      {p.pin}
                    </text>
                  </g>
                ))}
                <text
                  x={b.x + b.w / 2 + (right ? 12 : -12)}
                  y={b.y + 16}
                  textAnchor="middle"
                  className="fill-ws-text font-mono text-[8px] font-semibold"
                >
                  {b.id}
                </text>
                {b.icon && (
                  <BlockIconShape
                    icon={b.icon}
                    x={b.x + b.w / 2 + (right ? 18 : -18)}
                    y={b.y + b.h / 2 + 6}
                  />
                )}
              </g>
            );
          })}

          {diagram.symbols.map((s) => {
            const selected = selectedId === s.id;
            const out = outputs[s.id];
            const value =
              s.kind === "resistor"
                ? ohmsLabel(byId.get(s.id)?.props.ohms)
                : out?.kind === "reading"
                  ? readingText(out)
                  : null;
            const name = parts.get(s.part)?.name ?? s.part;
            const lit = out?.kind === "led" ? out.brightness : 0;
            const sounding = out?.kind === "buzzer" && out.hz > 0;
            return (
              <g key={s.id} {...partProps(s.id, s.part)}>
                <rect
                  className="focus"
                  x={s.x - 4}
                  y={s.y - 31}
                  width={SYMBOL_W + 8}
                  height={47}
                  rx={6}
                  fill="transparent"
                  stroke={selected ? "var(--color-lime)" : "transparent"}
                  strokeDasharray={selected ? "4 3" : undefined}
                />
                <title>{`${s.id} · ${name}`}</title>
                <text
                  x={s.x + SYMBOL_W / 2}
                  y={s.y - 21}
                  textAnchor="middle"
                  className="fill-ws-text font-mono text-[7.5px] font-semibold"
                >
                  {value ? `${s.id} ${value}` : s.id}
                </text>
                <g
                  transform={
                    s.flip
                      ? `translate(${s.x + SYMBOL_W} ${s.y}) scale(-1 1)`
                      : `translate(${s.x} ${s.y})`
                  }
                  className={selected ? "stroke-lime" : LINE}
                  fill="none"
                  strokeWidth={1.5}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <TwoPinShape
                    kind={s.kind}
                    lit={lit}
                    green={s.part === "led-green"}
                    sounding={sounding}
                    closed={Number(byId.get(s.id)?.props.closed) === 1}
                    blown={Number(byId.get(s.id)?.props.blown) === 1}
                  />
                </g>
                {/* Letters stay readable when the symbol is mirrored. */}
                {s.kind === "motor" && (
                  <text
                    x={s.x + SYMBOL_W / 2}
                    y={s.y + 3.5}
                    textAnchor="middle"
                    className="fill-ws-text text-[10px] font-semibold"
                  >
                    M
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

/** The Uno as a labelled box; only the pins something is wired to. */
function Board({ diagram, name }: { diagram: Diagram; name: string }) {
  const { board } = diagram;
  return (
    <g>
      <rect
        x={board.x}
        y={board.y}
        width={board.w}
        height={board.h}
        rx={6}
        strokeWidth={1.5}
        className="fill-ws-panel stroke-ws-text/70"
      />
      <text
        x={board.x + board.w / 2}
        y={board.y + 18}
        textAnchor="middle"
        className="fill-ws-text text-[9px] font-semibold"
      >
        {name}
      </text>
      {board.pins.map((p) => {
        const right = p.side === "right";
        return (
          <g key={p.pin}>
            <path d={path([p.edge, p.at])} strokeWidth={1.5} className={LINE} />
            <text
              x={p.edge.x + (right ? -5 : 5)}
              y={p.edge.y + 2.5}
              textAnchor={right ? "end" : "start"}
              className="fill-ws-muted font-mono text-[7.5px]"
            >
              {p.pin}
            </text>
          </g>
        );
      })}
    </g>
  );
}

/** IEC symbols, drawn from x = 0 to SYMBOL_W around y = 0; pins at both ends. */
function TwoPinShape({
  kind,
  lit,
  green,
  sounding,
  closed,
  blown,
}: {
  kind: SymbolKind;
  lit: number;
  green: boolean;
  sounding: boolean;
  /** A switch: closed or open. */
  closed: boolean;
  /** A bulb or a fuse that has given way. */
  blown: boolean;
}): ReactNode {
  const arrow = (x1: number, y1: number, x2: number, y2: number) => {
    // A short line with a small head at (x2, y2).
    const a = Math.atan2(y2 - y1, x2 - x1);
    const h = 3;
    const l = { x: x2 - h * Math.cos(a - 0.5), y: y2 - h * Math.sin(a - 0.5) };
    const r = { x: x2 - h * Math.cos(a + 0.5), y: y2 - h * Math.sin(a + 0.5) };
    return (
      <path
        d={`M${x1} ${y1}L${x2} ${y2}M${l.x} ${l.y}L${x2} ${y2}L${r.x} ${r.y}`}
        strokeWidth={1}
      />
    );
  };
  switch (kind) {
    case "resistor":
      return (
        <>
          <path d="M0 0H8M32 0H40" />
          <rect x={8} y={-5} width={24} height={10} />
        </>
      );
    case "ldr":
      return (
        <>
          <path d="M0 0H8M32 0H40" />
          <rect x={8} y={-5} width={24} height={10} />
          {/* Light falling on it. */}
          {arrow(6, -17, 13, -8)}
          {arrow(13, -17, 20, -8)}
        </>
      );
    case "led": {
      const glow = green ? "var(--color-wire-signal)" : "var(--color-led-on)";
      return (
        <>
          {lit > 0 && (
            <circle
              data-diagram-led-on=""
              cx={20}
              cy={0}
              r={13}
              fill={glow}
              opacity={0.15 + 0.35 * lit}
              stroke="none"
            />
          )}
          <path d="M0 0H13M27 0H40M27 -8V8" />
          <path d="M13 -8V8L27 0Z" fill={lit > 0 ? glow : "none"} />
          {/* Light coming out of it. */}
          {arrow(19, -10, 25, -16)}
          {arrow(24, -8, 30, -14)}
        </>
      );
    }
    case "button":
      return (
        <>
          <path d="M0 0H10M30 0H40" />
          <circle cx={10} cy={0} r={1.6} />
          <circle cx={30} cy={0} r={1.6} />
          {/* The contact, pushed down by the button on top. */}
          <path d="M8 -6H32M20 -6V-13M15 -13H25" />
        </>
      );
    case "buzzer":
      return (
        <>
          <path d="M0 0H10M30 0H40" />
          <rect x={10} y={-5} width={20} height={10} />
          <path d="M10 -5Q20 -14 30 -5" />
          <path d="M4 -7H8M6 -9V-5" strokeWidth={1} />
          {sounding && (
            <g data-diagram-buzzer-on="" className="stroke-lime">
              <path d="M31 -10A8 8 0 0 1 31 -2" />
              <path d="M34 -13A12 12 0 0 1 34 1" />
            </g>
          )}
        </>
      );
    case "motor":
      return (
        <>
          <path d="M0 0H10M30 0H40" />
          <circle cx={20} cy={0} r={10} />
        </>
      );
    case "battery":
      return (
        <>
          <path d="M0 0H14M26 0H40M14 -10V10M22 -10V10" />
          <path d="M18 -5V5M26 -5V5" strokeWidth={3} />
          <path d="M6 -10H10M8 -12V-8" strokeWidth={1} />
        </>
      );
    // One cell: the long thin line is plus, the short thick one is minus.
    case "cell":
      return (
        <>
          <path d="M0 0H17M23 0H40M17 -10V10" />
          <path d="M23 -5V5" strokeWidth={3} />
          <path d="M7 -10H11M9 -12V-8" strokeWidth={1} />
        </>
      );
    case "lamp":
      return (
        <>
          {lit > 0 && (
            <circle
              data-diagram-led-on=""
              cx={20}
              cy={0}
              r={14}
              fill="#FFD84A"
              opacity={0.2 + 0.5 * lit}
              stroke="none"
            />
          )}
          <path d="M0 0H11M29 0H40" />
          {/* A burnt-out bulb is drawn broken. */}
          <circle cx={20} cy={0} r={9} strokeDasharray={blown ? "2.5 2.5" : undefined} />
          <path d="M13.6 -6.4L26.4 6.4M13.6 6.4L26.4 -6.4" opacity={blown ? 0.4 : 1} />
        </>
      );
    case "switch":
      return (
        <>
          <path d="M0 0H10M30 0H40" />
          <circle cx={10} cy={0} r={1.6} />
          <circle cx={30} cy={0} r={1.6} />
          {/* The lever: down across the gap when closed, lifted when open. */}
          <path
            d={closed ? "M10 0H30" : "M10 0L28 -9"}
            data-diagram-switch={closed ? "closed" : "open"}
          />
        </>
      );
    case "fuse":
      return (
        <>
          <rect x={8} y={-5} width={24} height={10} />
          {/* The thin wire through the middle; a blown fuse has a gap in it. */}
          <path d={blown ? "M0 0H16M24 0H40" : "M0 0H40"} />
        </>
      );
    // A meter: a circle with its letter, as in every school book.
    case "voltmeter":
    case "ammeter":
      return (
        <>
          <path d="M0 0H11M29 0H40" />
          <circle cx={20} cy={0} r={9} />
          <text
            x={20}
            y={3.5}
            textAnchor="middle"
            stroke="none"
            className="fill-ws-text text-[10px] font-semibold"
          >
            {kind === "voltmeter" ? "V" : "A"}
          </text>
        </>
      );
    // A thing being tested: a dashed box, because it has no symbol of its own.
    case "object":
      return (
        <>
          <path d="M0 0H9M31 0H40" />
          <rect x={9} y={-6} width={22} height={12} rx={3} strokeDasharray="3 2" />
        </>
      );
    // A coil round an iron core (the line above it).
    case "coil":
      return (
        <>
          <path d="M0 0H8M32 0H40M8 -7H32" />
          <path d="M8 0a3 3 0 0 1 6 0a3 3 0 0 1 6 0a3 3 0 0 1 6 0a3 3 0 0 1 6 0" />
        </>
      );
  }
}

/** A power symbol: upright at the end of a row, a sideways flag on a box's or the board's pin. */
function PowerSymbol({ at, dir, label }: { at: Pt; dir: Dir; label: string }) {
  if (dir === "up" || dir === "down") {
    return (
      <g>
        <path
          d={`M${at.x} ${at.y}V${at.y - 9}M${at.x - 7} ${at.y - 9}H${at.x + 7}`}
          strokeWidth={1.5}
          fill="none"
          className={LINE}
        />
        <text
          x={at.x}
          y={at.y - 13}
          textAnchor="middle"
          className="fill-ws-text font-mono text-[7.5px] font-semibold"
        >
          {label}
        </text>
      </g>
    );
  }
  const s = dir === "right" ? 1 : -1;
  return (
    <g>
      <path
        d={`M${at.x} ${at.y}H${at.x + s * 8}M${at.x + s * 8} ${at.y - 6}V${at.y + 6}`}
        strokeWidth={1.5}
        fill="none"
        className={LINE}
      />
      <text
        x={at.x + s * 11}
        y={at.y + 2.5}
        textAnchor={s === 1 ? "start" : "end"}
        className="fill-ws-text font-mono text-[7.5px] font-semibold"
      >
        {label}
      </text>
    </g>
  );
}

/** A ground symbol: hanging down at the end of a row, turned sideways on a box's or the board's pin. */
function GroundSymbol({ at, dir }: { at: Pt; dir: Dir }) {
  const d =
    dir === "up" || dir === "down"
      ? `M${at.x} ${at.y}V${at.y + 6}M${at.x - 7} ${at.y + 6}H${at.x + 7}M${at.x - 4.5} ${at.y + 9.5}H${at.x + 4.5}M${at.x - 2} ${at.y + 13}H${at.x + 2}`
      : (() => {
          const s = dir === "right" ? 1 : -1;
          const x = (n: number) => at.x + s * n;
          return `M${at.x} ${at.y}H${x(6)}M${x(6)} ${at.y - 7}V${at.y + 7}M${x(9.5)} ${at.y - 4.5}V${at.y + 4.5}M${x(13)} ${at.y - 2}V${at.y + 2}`;
        })();
  return <path d={d} strokeWidth={1.5} fill="none" strokeLinecap="round" className={LINE} />;
}

/** A name tag: wires with the same name are joined, even where no line is drawn between them. */
function NameTag({ at, dir, text }: { at: Pt; dir: -1 | 1; text: string }) {
  const w = 10 + text.length * 5;
  const x = (n: number) => at.x + dir * n;
  return (
    <g>
      <path
        d={`M${at.x} ${at.y}L${x(5)} ${at.y - 6}H${x(w)}V${at.y + 6}H${x(5)}Z`}
        strokeWidth={1.2}
        className="fill-ws-panel-2 stroke-ws-text/70"
      />
      <text
        x={x(5 + (w - 5) / 2)}
        y={at.y + 2.5}
        textAnchor="middle"
        className="fill-ws-text font-mono text-[7px]"
      >
        {text}
      </text>
    </g>
  );
}

/** The well-known symbol drawn inside a box (potentiometer, relay, servo). */
function BlockIconShape({ icon, x, y }: { icon: BlockIcon; x: number; y: number }) {
  const common = {
    fill: "none",
    strokeWidth: 1.2,
    strokeLinecap: "round" as const,
    className: "stroke-ws-text/80",
  };
  if (icon === "pot") {
    return (
      <g {...common}>
        <path d={`M${x - 16} ${y}H${x - 10}M${x + 10} ${y}H${x + 16}`} />
        <rect x={x - 10} y={y - 4} width={20} height={8} />
        <path
          d={`M${x} ${y + 12}V${y + 5}M${x - 2.5} ${y + 7.5}L${x} ${y + 5}L${x + 2.5} ${y + 7.5}`}
        />
      </g>
    );
  }
  if (icon === "relay") {
    return (
      <g {...common}>
        <rect x={x - 16} y={y - 6} width={10} height={12} />
        <path d={`M${x - 11} ${y - 6}L${x - 11} ${y + 6}`} strokeDasharray="1.5 1.5" />
        <path
          d={`M${x} ${y + 4}L${x + 12} ${y - 4}M${x + 12} ${y + 4}H${x + 16}M${x - 2} ${y + 4}H${x}`}
        />
      </g>
    );
  }
  return (
    <g>
      <circle cx={x} cy={y} r={9} {...common} />
      <text x={x} y={y + 3.5} textAnchor="middle" className="fill-ws-text text-[9px] font-semibold">
        M
      </text>
    </g>
  );
}
