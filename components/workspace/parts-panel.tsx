"use client";

import { AlertTriangle, CheckCircle2, Plus, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import type { SafetyResult } from "@/lib/safety/checker";
import type { CheckItem } from "@/lib/workspace/circuit";
import { useWorkspace } from "@/lib/workspace/store";
import type { WorkspacePart } from "@/lib/workspace/types";
import { SafetyCheck } from "./safety-check";

/** New parts land in a free-ish spot near the top left, stepping so they don't stack exactly. */
function dropPoint(count: number) {
  return { x: 30 + (count % 5) * 45, y: 30 + Math.floor(count / 5) * 40 };
}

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
  const { select, addPart } = useWorkspace.getState();
  const [adding, setAdding] = useState(false);
  const placeable = [...parts.values()].filter(
    (p) => p.simModel !== "board" && p.simModel !== "none",
  );
  const nameOf = (id: string) => {
    const c = netlist.components.find((k) => k.id === id);
    return c ? `${id} (${parts.get(c.part)?.name ?? c.part})` : id;
  };

  return (
    <div className="flex flex-col gap-5">
      <section aria-labelledby="ws-parts-title">
        <h2 id="ws-parts-title" className="eyebrow !text-ws-muted">
          {t("parts.title")}
        </h2>
        <ul className="mt-2 flex flex-col gap-1">
          <li className="px-2 py-1.5 text-sm text-ws-muted">{t("parts.board")}</li>
          {netlist.components.map((c) => {
            const info = parts.get(c.part);
            const selected = selection?.kind === "component" && selection.id === c.id;
            return (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => select({ kind: "component", id: c.id })}
                  aria-pressed={selected}
                  className={`flex min-h-11 w-full items-center gap-3 rounded-input px-2 text-start text-sm ${
                    selected ? "bg-ws-line text-ws-text" : "text-ws-text hover:bg-ws-panel-2"
                  }`}
                >
                  {info && (
                    // eslint-disable-next-line @next/next/no-img-element -- static SVG, works offline
                    <img src={info.image} alt="" className="size-8 shrink-0 object-contain" />
                  )}
                  <span className="min-w-0">
                    <span className="block truncate">{info?.name ?? c.part}</span>
                    <span className="font-mono text-xs text-ws-muted" dir="ltr">
                      {c.id}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        {netlist.components.length === 0 && (
          <p className="mt-2 text-sm text-ws-muted">{t("parts.empty")}</p>
        )}

        <button
          type="button"
          onClick={() => setAdding((a) => !a)}
          aria-expanded={adding}
          aria-controls="ws-add-part"
          className="mt-3 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-button border border-ws-line text-sm font-semibold text-ws-text hover:bg-ws-panel-2"
        >
          {adding ? (
            <X className="size-4" aria-hidden="true" />
          ) : (
            <Plus className="size-4" aria-hidden="true" />
          )}
          {adding ? t("parts.closeAdd") : t("parts.add")}
        </button>
        {adding && (
          <div id="ws-add-part" className="mt-3">
            <p className="text-sm text-ws-muted">{t("parts.addHint")}</p>
            <ul className="mt-2 grid grid-cols-2 gap-2">
              {placeable.map((p) => (
                <li key={p.slug}>
                  <button
                    type="button"
                    onClick={() => {
                      addPart(p.slug, dropPoint(netlist.components.length), p.defaultProps);
                      setAdding(false);
                    }}
                    className="flex min-h-11 w-full flex-col items-center gap-1 rounded-input border border-ws-line bg-ws-panel-2 p-2 text-center text-xs text-ws-text hover:border-ws-muted"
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
      </section>

      <section aria-labelledby="ws-checks-title">
        <h2 id="ws-checks-title" className="eyebrow !text-ws-muted">
          {t("checks.title")}
        </h2>
        <ul className="mt-2 flex flex-col gap-2" aria-live="polite">
          {/* A short is shown once, in the safety check below. */}
          {checks
            .filter((item) => item.kind !== "short")
            .map((item, i) => {
              const ok = item.kind === "allGood";
              const text =
                item.kind === "allGood"
                  ? t("checks.allGood")
                  : t(`checks.${item.kind}`, {
                      part: nameOf(item.component),
                      pin: "pin" in item ? item.pin : "",
                    });
              return (
                <li
                  key={i}
                  className={`flex gap-2 rounded-input p-2.5 text-sm ${
                    ok ? "bg-ws-panel-2 text-ws-text" : "bg-warn-bg text-warn-fg"
                  }`}
                >
                  {ok ? (
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-lime" aria-hidden="true" />
                  ) : (
                    <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                  )}
                  <span>{text}</span>
                </li>
              );
            })}
        </ul>
      </section>

      <SafetyCheck
        result={safety}
        nameOf={nameOf}
        onShowPart={onShowPart}
        onAskMentor={onAskMentor}
      />
    </div>
  );
}
