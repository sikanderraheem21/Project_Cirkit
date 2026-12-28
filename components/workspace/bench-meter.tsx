"use client";

import { useTranslations } from "next-intl";
import type { BenchState } from "@/lib/bench/solve";
import { useWorkspace } from "@/lib/workspace/store";
import type { WorkspacePart } from "@/lib/workspace/types";

/** The end of each dial's scale: three cells give 4.5 V, and a fuse goes at 0.5 A. */
const FULL_VOLTS = 5;
const FULL_AMPS = 1;
/** Below these a meter's needle would not move: read as nothing. */
const SOME_VOLTS = 0.01;
const SOME_AMPS = 0.001;

const TICKS = [0, 0.25, 0.5, 0.75, 1];
/** A point on the dial's arc: 0 is the left end of the scale, 1 the right end. */
const onArc = (share: number, radius: number) => {
  const angle = Math.PI * (1 - share);
  return { x: 60 + radius * Math.cos(angle), y: 60 - radius * Math.sin(angle) };
};

/** A meter's face: a half-circle scale and a needle. Past the end of the scale the needle stops. */
function Dial({ value, full, unit }: { value: number; full: number; unit: "V" | "A" }) {
  const tip = onArc(Math.min(1, value / full), 40);
  return (
    <svg viewBox="0 0 120 70" className="h-16 w-28 shrink-0" aria-hidden="true">
      <path
        d="M 12 60 A 48 48 0 0 1 108 60"
        fill="none"
        stroke="var(--color-ws-line)"
        strokeWidth="3"
      />
      {TICKS.map((share) => {
        const from = onArc(share, 48);
        const to = onArc(share, 41);
        return (
          <line
            key={share}
            x1={from.x}
            y1={from.y}
            x2={to.x}
            y2={to.y}
            stroke="var(--color-ws-muted)"
            strokeWidth="2"
          />
        );
      })}
      <line
        x1="60"
        y1="60"
        x2={tip.x}
        y2={tip.y}
        stroke="var(--color-lime)"
        strokeWidth="3"
        strokeLinecap="round"
        className="transition-all duration-300 motion-reduce:transition-none"
      />
      <circle cx="60" cy="60" r="4" fill="var(--color-lime)" />
      <text x="60" y="38" textAnchor="middle" fontSize="14" fill="var(--color-ws-muted)">
        {unit}
      </text>
    </svg>
  );
}

/** "0.25 A": always left to right, also inside Urdu. */
function Reading({ value, unit }: { value: number; unit: "V" | "A" }) {
  return (
    <bdi dir="ltr" data-testid="meter-reading" className="font-display text-2xl text-ws-text">
      {value.toFixed(2)} {unit}
    </bdi>
  );
}

/**
 * The first-circuit bench's two meters. Tap a wire and the ammeter reads the current in it; tap a
 * part and the voltmeter reads the push across it. The numbers come from the same solver that
 * lights the bulb (lib/bench/solve.ts), so they change the moment the circuit does. It follows
 * what is selected, so it works the same in 2D, in 3D and on the diagram.
 */
export function BenchMeter({
  state,
  parts,
}: {
  state: BenchState;
  parts: ReadonlyMap<string, WorkspacePart>;
}) {
  const t = useTranslations("bench.meter");
  const selection = useWorkspace((s) => s.selection);
  const netlist = useWorkspace((s) => s.netlist);

  const wire = selection?.kind === "wire" ? state.flow[selection.index] : undefined;
  const part =
    selection?.kind === "component"
      ? netlist.components.find((c) => c.id === selection.id)
      : undefined;
  const read = part && state.meter[part.id];
  const name = part ? (parts.get(part.part)?.name ?? part.id) : "";

  let body = <p className="text-ws-muted">{t("pick")}</p>;
  if (wire !== undefined) {
    const amps = Math.abs(wire);
    body = (
      <>
        <Dial value={amps} full={FULL_AMPS} unit="A" />
        <div className="flex min-w-0 flex-col gap-1">
          <span className="text-xs font-semibold text-ws-muted uppercase">{t("ammeter")}</span>
          <Reading value={amps} unit="A" />
          <p>{t(amps >= SOME_AMPS ? "wire" : "wireNone")}</p>
        </div>
      </>
    );
  } else if (read) {
    const volts = Math.abs(read.volts);
    body = (
      <>
        <Dial value={volts} full={FULL_VOLTS} unit="V" />
        <div className="flex min-w-0 flex-col gap-1">
          <span className="text-xs font-semibold text-ws-muted uppercase">{t("voltmeter")}</span>
          <Reading value={volts} unit="V" />
          <p>{t(volts >= SOME_VOLTS ? "part" : "partNone", { name })}</p>
          <p className="text-ws-muted">
            {t("through")}{" "}
            <bdi dir="ltr" className="text-ws-text">
              {read.amps.toFixed(2)} A
            </bdi>
          </p>
        </div>
      </>
    );
  }

  return (
    <div
      role="status"
      data-testid="bench-meter"
      className="flex items-center gap-4 rounded-card border border-ws-line px-4 py-3 text-sm leading-snug text-ws-text lg:pointer-events-auto lg:max-w-2xl lg:rounded-3xl lg:hud-glass"
    >
      {body}
    </div>
  );
}
