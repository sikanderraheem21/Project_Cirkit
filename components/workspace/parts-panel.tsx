"use client";

import { AlertTriangle, CheckCircle2, OctagonAlert, Plus, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef, useState, type PointerEvent } from "react";
import { benchSpot } from "@/lib/bench/parts";
import { layoutFor } from "@/lib/canvas/layout";
import type { SafetyResult } from "@/lib/safety/checker";
import type { CheckItem } from "@/lib/workspace/circuit";
import { useWorkspace } from "@/lib/workspace/store";
import type { WorkspacePart } from "@/lib/workspace/types";
import { Health, problemCount } from "./health";

/** New parts land in a free-ish spot near the top left, stepping so they don't stack exactly. */
function dropPoint(count: number) {
  return { x: 30 + (count % 5) * 45, y: 30 + Math.floor(count / 5) * 40 };
}

/**
 * The parts on the board, the list to add one from, and the checks. On a phone it is one page.
 * On a wide screen the parts are a narrow rail of pictures at the side of the bench, with a
 * badge at its foot that says how many things still need fixing.
 */
export function PartsPanel({
  parts,
  checks,
  safety,
  onShowPart,
  onAskMentor,
}: {
  parts: ReadonlyMap<string, WorkspacePart>;
  checks: CheckItem[];
  safety: SafetyResult;
  onShowPart: (id: string) => void;
  onAskMentor: () => void;
}) {
  const t = useTranslations("workspace");
  const netlist = useWorkspace((s) => s.netlist);
  const selection = useWorkspace((s) => s.selection);
  // The first-circuit bench: no Uno, and the line under the bench says what is wrong, so the
  // Uno's wiring checks are left out.
  const boardless = useWorkspace((s) => s.boardless);
  const { select, addPart } = useWorkspace.getState();
  const [adding, setAdding] = useState(false);

  /** Puts a part on the bench: where it was dropped, or in the next free-ish spot. */
  const place = (p: WorkspacePart, at?: { x: number; y: number }) => {
    const on = useWorkspace.getState().netlist.components;
    const count = on.length;
    addPart(p.slug, at ?? (boardless ? benchSpot(count, on) : dropPoint(count)), p.defaultProps);
    setAdding(false);
  };
  // A part can also be dragged from the list onto the 2D bench (wide screens, where both show).
  // MDN (read 2026-12-29): setPointerCapture makes the button "the capture target of future
  // pointer events" until pointerup; elementFromPoint takes viewport coordinates and skips
  // elements with `pointer-events: none`, so the picture that follows the pointer is not found.
  const carried = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const dropped = useRef(false);
  const [ghost, setGhost] = useState<{ image: string; x: number; y: number } | null>(null);
  const onPick = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 || !document.querySelector("svg[data-circuit-canvas]")) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    carried.current = { x: e.clientX, y: e.clientY, moved: false };
    dropped.current = false;
  };
  const onCarry = (e: PointerEvent<HTMLButtonElement>) => {
    const from = carried.current;
    if (!from) return;
    if (!from.moved && Math.hypot(e.clientX - from.x, e.clientY - from.y) < 8) return;
    from.moved = true;
    const image = e.currentTarget.querySelector("img")?.getAttribute("src");
    if (image) setGhost({ image, x: e.clientX, y: e.clientY });
  };
  const onDrop = (e: PointerEvent<HTMLButtonElement>, p: WorkspacePart) => {
    const from = carried.current;
    carried.current = null;
    setGhost(null);
    if (!from?.moved) return;
    // The click that follows this pointerup must not add the part a second time.
    dropped.current = true;
    const svg = document
      .elementFromPoint(e.clientX, e.clientY)
      ?.closest<SVGSVGElement>("svg[data-circuit-canvas]");
    const ctm = svg?.getScreenCTM();
    // Let go anywhere else: nothing is added, as if the drag were called off.
    if (!ctm) return;
    const at = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
    const size = layoutFor(p.slug);
    place(p, {
      x: Math.round((at.x - (size?.w ?? 0) / 2) / 5) * 5,
      y: Math.round((at.y - (size?.h ?? 0) / 2) / 5) * 5,
    });
  };
  // The checks stay put away until asked for, except when something is not safe to build:
  // that comes to the student by itself (until they close it).
  const [wantChecks, setWantChecks] = useState<boolean | null>(null);
  const placeable = [...parts.values()].filter(
    (p) => p.simModel !== "board" && p.simModel !== "none",
  );
  const nameOf = (id: string) => {
    const c = netlist.components.find((k) => k.id === id);
    return c ? `${id} (${parts.get(c.part)?.name ?? c.part})` : id;
  };
  const toFix = problemCount(checks, safety);
  const blocked = safety.status === "block";
  const showChecks = wantChecks ?? blocked;

  return (
    <div className="flex flex-col gap-5 lg:contents">
      <section
        data-tour="parts"
        aria-labelledby="ws-parts-title"
        className="lg:absolute lg:start-3 lg:top-[4.75rem] lg:z-20 lg:flex lg:max-h-[calc(100dvh-5.5rem)] lg:w-24 lg:flex-col lg:rounded-3xl lg:p-1.5 lg:hud-glass"
      >
        <h2 id="ws-parts-title" className="eyebrow !text-ws-muted lg:sr-only">
          {t("parts.title")}
        </h2>
        <ul className="mt-2 flex flex-col gap-1 lg:mt-0 lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
          {!boardless && (
            <li className="px-2 py-1.5 text-sm text-ws-muted lg:hidden">{t("parts.board")}</li>
          )}
          {netlist.components.map((c) => {
            const info = parts.get(c.part);
            const selected = selection?.kind === "component" && selection.id === c.id;
            return (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => select({ kind: "component", id: c.id })}
                  aria-pressed={selected}
                  className={`flex min-h-11 w-full items-center gap-3 rounded-input px-2 text-start text-sm lg:flex-col lg:gap-1 lg:rounded-2xl lg:px-1 lg:py-2 lg:text-center lg:text-[11px] lg:leading-tight ${
                    selected
                      ? "bg-ws-line text-ws-text lg:ring-1 lg:ring-lime lg:ring-inset"
                      : "text-ws-text hover:bg-ws-panel-2"
                  }`}
                >
                  {info && (
                    // eslint-disable-next-line @next/next/no-img-element -- static SVG, works offline
                    <img
                      src={info.image}
                      alt=""
                      className="size-8 shrink-0 object-contain lg:size-10"
                    />
                  )}
                  <span className="min-w-0 lg:w-full">
                    <span className="block truncate lg:line-clamp-2 lg:whitespace-normal">
                      {info?.name ?? c.part}
                    </span>
                    <span className="font-mono text-xs text-ws-muted lg:text-[10px]" dir="ltr">
                      {c.id}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        {netlist.components.length === 0 && (
          <p className="mt-2 text-sm text-ws-muted lg:mt-0 lg:p-1 lg:text-center lg:text-[11px] lg:leading-tight">
            {t("parts.empty")}
          </p>
        )}

        <button
          type="button"
          onClick={() => setAdding((a) => !a)}
          aria-expanded={adding}
          aria-controls="ws-add-part"
          className="mt-3 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-button border border-ws-line text-sm font-semibold text-ws-text hover:bg-ws-panel-2 lg:mt-1.5 lg:flex-col lg:gap-0.5 lg:rounded-2xl lg:border-dashed lg:border-lime lg:px-1 lg:py-2 lg:text-[11px] lg:leading-tight"
        >
          {adding ? (
            <X className="size-4 lg:size-5" aria-hidden="true" />
          ) : (
            <Plus className="size-4 lg:size-5" aria-hidden="true" />
          )}
          {adding ? t("parts.closeAdd") : t("parts.add")}
        </button>

        {/* Wide screens: how many things still need fixing. It opens the checks. */}
        <button
          type="button"
          onClick={() => setWantChecks(!showChecks)}
          aria-expanded={showChecks}
          aria-controls="ws-health"
          data-testid="health-badge"
          className={`mt-1.5 hidden min-h-11 w-full flex-col items-center justify-center gap-0.5 rounded-2xl px-1 py-2 text-[11px] leading-tight font-semibold ${
            boardless ? "" : "lg:flex"
          } ${
            showChecks ? "bg-ws-line" : "hover:bg-ws-panel-2"
          } ${toFix === 0 ? "text-lime" : blocked ? "text-led-on" : "text-wire-power"}`}
        >
          {toFix === 0 ? (
            <CheckCircle2 className="size-5" aria-hidden="true" />
          ) : blocked ? (
            <OctagonAlert className="size-5" aria-hidden="true" />
          ) : (
            <AlertTriangle className="size-5" aria-hidden="true" />
          )}
          {toFix === 0 ? t("checks.ready") : t("checks.toFix", { count: toFix })}
        </button>
      </section>

      {adding && (
        <div
          id="ws-add-part"
          className="-mt-2 lg:absolute lg:start-[var(--hud-start)] lg:top-[4.75rem] lg:z-40 lg:mt-0 lg:max-h-[70dvh] lg:w-80 lg:overflow-y-auto lg:rounded-3xl lg:p-4 lg:hud-glass"
        >
          <p className="text-sm text-ws-muted">{t("parts.addHint")}</p>
          <ul className="mt-2 grid grid-cols-2 gap-2">
            {placeable.map((p) => (
              <li key={p.slug}>
                <button
                  type="button"
                  onPointerDown={onPick}
                  onPointerMove={onCarry}
                  onPointerUp={(e) => onDrop(e, p)}
                  onPointerCancel={() => {
                    carried.current = null;
                    setGhost(null);
                  }}
                  onClick={() => {
                    // A drag has already put the part down.
                    if (dropped.current) {
                      dropped.current = false;
                      return;
                    }
                    place(p);
                  }}
                  className="flex min-h-11 w-full flex-col items-center gap-1 rounded-input border border-ws-line bg-ws-panel-2 p-2 text-center text-xs text-ws-text hover:border-ws-muted lg:touch-none"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- static SVG, works offline */}
                  <img src={p.image} alt="" className="h-10 w-full object-contain" />
                  {p.name}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* The part being dragged follows the pointer. It catches no taps, so the bench under it
          can be found when it is let go. */}
      {ghost && (
        // eslint-disable-next-line @next/next/no-img-element -- static SVG, works offline
        <img
          src={ghost.image}
          alt=""
          aria-hidden="true"
          data-testid="part-ghost"
          style={{ left: ghost.x, top: ghost.y }}
          className="pointer-events-none fixed z-50 h-16 w-20 -translate-x-1/2 -translate-y-1/2 object-contain opacity-80"
        />
      )}

      {!boardless && (
        <Health
          open={showChecks}
          checks={checks}
          safety={safety}
          nameOf={nameOf}
          onShowPart={onShowPart}
          onAskMentor={onAskMentor}
        />
      )}
    </div>
  );
}
