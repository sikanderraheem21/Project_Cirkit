"use client";

import { Cable, RefreshCw, ToggleLeft, ToggleRight, Trash2, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState, type FormEvent } from "react";
import { BOARD_ID } from "@/lib/canvas/layout";
import type { PinTypeOf } from "@/lib/netlist/edit";
import type { WireColor } from "@/lib/netlist/schema";
import { ohmsLabel, RESISTOR_VALUES } from "@/lib/workspace/ohms";
import { useWorkspace } from "@/lib/workspace/store";
import type { WorkspacePart } from "@/lib/workspace/types";
import { useGlow } from "./use-glow";

const COLORS: WireColor[] = ["signal", "power", "data", "analog", "ground"];

const barButton =
  "inline-flex min-h-11 shrink-0 items-center gap-2 rounded-input border border-ws-line bg-ws-panel-2 px-3 text-sm whitespace-nowrap text-ws-text hover:bg-ws-line";

/** Actions for what is selected on the canvas, the wire being drawn, or the Connect form. */
export function SelectionBar({
  parts,
  boardPins,
  typeOf,
  hint,
}: {
  parts: ReadonlyMap<string, WorkspacePart>;
  boardPins: string[];
  typeOf: PinTypeOf;
  /** Shown in place of the 2D canvas tips (the 3D view has its own). */
  hint?: string;
}) {
  const t = useTranslations("workspace");
  const netlist = useWorkspace((s) => s.netlist);
  const selection = useWorkspace((s) => s.selection);
  const pending = useWorkspace((s) => s.pending);
  const connecting = useWorkspace((s) => s.connecting);
  const glow = useGlow(parts);
  const { cancelWire, removePart, removeWire, setWireColor, setPartProp } = useWorkspace.getState();
  const [connectFrom, setConnectFrom] = useState<string | null>(null);

  if (connectFrom !== null) {
    return (
      <ConnectForm
        initialComponent={connectFrom}
        parts={parts}
        boardPins={boardPins}
        typeOf={typeOf}
        onClose={() => setConnectFrom(null)}
      />
    );
  }

  if (pending) {
    return (
      <div className="flex flex-wrap items-center gap-2 text-sm text-ws-text" role="status">
        <span>{t("canvas.wiringFrom", { pin: `${pending.c} · ${pending.pin}` })}</span>
        {/* Why some pins glow, and which one is the usual place. */}
        {glow.pins.size > 0 && (
          <span className="text-ws-muted">
            {glow.best
              ? t("canvas.glowBest", { pin: `${glow.best.c} · ${glow.best.pin}` })
              : t("canvas.glowTo")}
          </span>
        )}
        <button type="button" onClick={cancelWire} className={barButton}>
          <X className="size-4" aria-hidden="true" />
          {t("canvas.cancel")}
        </button>
      </div>
    );
  }

  // "Connect a wire" was asked for, and no pin is chosen yet.
  if (connecting) {
    return (
      <div className="flex flex-wrap items-center gap-2 text-sm text-ws-text" role="status">
        <span>{t("canvas.glowFrom")}</span>
        <button type="button" onClick={cancelWire} className={barButton}>
          <X className="size-4" aria-hidden="true" />
          {t("canvas.cancel")}
        </button>
      </div>
    );
  }

  if (selection?.kind === "component") {
    const c = netlist.components.find((k) => k.id === selection.id);
    if (!c) return null;
    // The first-circuit bench: a switch is worked from here too, and a blown part replaced.
    const model = parts.get(c.part)?.simModel;
    const closed = Number(c.props.closed) === 1;
    const blown = Number(c.props.blown) === 1;
    return (
      <div className="flex flex-wrap items-center gap-2">
        <span className="me-1 text-sm text-ws-text">
          {parts.get(c.part)?.name}{" "}
          <span className="font-mono text-xs text-ws-muted">({c.id})</span>
        </span>
        {model === "switch" && (
          <button
            type="button"
            onClick={() => setPartProp(c.id, "closed", closed ? 0 : 1)}
            aria-pressed={closed}
            data-testid="switch-toggle"
            className={barButton}
          >
            {closed ? (
              <ToggleRight className="size-4 text-lime" aria-hidden="true" />
            ) : (
              <ToggleLeft className="size-4" aria-hidden="true" />
            )}
            {t(closed ? "selection.openSwitch" : "selection.closeSwitch")}
          </button>
        )}
        {c.part === "resistor" && (
          // The value matters: too small a resistor and the safety check warns about the LED.
          <fieldset className="flex flex-wrap items-center gap-1" title={t("selection.ohmsWhy")}>
            <legend className="sr-only">
              {t("selection.ohms")}. {t("selection.ohmsWhy")}
            </legend>
            {RESISTOR_VALUES.map((value) => (
              <button
                key={value}
                type="button"
                data-testid={`ohms-${value}`}
                aria-pressed={Number(c.props.ohms ?? 220) === value}
                onClick={() => setPartProp(c.id, "ohms", value)}
                dir="ltr"
                className={`min-h-11 rounded-input border px-2 text-sm whitespace-nowrap ${
                  Number(c.props.ohms ?? 220) === value
                    ? "border-lime bg-lime font-semibold text-ink"
                    : "border-ws-line bg-ws-panel-2 text-ws-text hover:bg-ws-line"
                }`}
              >
                {ohmsLabel(value)}
              </button>
            ))}
          </fieldset>
        )}
        {blown && (model === "bulb" || model === "fuse") && (
          <button
            type="button"
            onClick={() => setPartProp(c.id, "blown", 0)}
            data-testid="replace-part"
            className={barButton}
          >
            <RefreshCw className="size-4" aria-hidden="true" />
            {t(model === "bulb" ? "selection.newBulb" : "selection.newFuse")}
          </button>
        )}
        <button type="button" onClick={() => setConnectFrom(c.id)} className={barButton}>
          <Cable className="size-4" aria-hidden="true" />
          {t("selection.connect")}
        </button>
        <button type="button" onClick={() => removePart(c.id)} className={barButton}>
          <Trash2 className="size-4" aria-hidden="true" />
          {t("selection.deletePart")}
        </button>
      </div>
    );
  }

  if (selection?.kind === "wire") {
    const w = netlist.wires[selection.index];
    if (!w) return null;
    return (
      <div className="flex flex-wrap items-center gap-2">
        <span className="me-1 font-mono text-xs text-ws-text" dir="ltr">
          {t("selection.wire", { from: `${w.from.c}.${w.from.pin}`, to: `${w.to.c}.${w.to.pin}` })}
        </span>
        <fieldset className="flex gap-1">
          <legend className="sr-only">{t("selection.wireColor")}</legend>
          {COLORS.map((color) => (
            <button
              key={color}
              type="button"
              aria-label={t(`selection.colors.${color}`)}
              title={t(`selection.colors.${color}`)}
              aria-pressed={w.color === color}
              onClick={() => setWireColor(selection.index, color)}
              className={`grid size-11 place-items-center rounded-input border ${
                w.color === color ? "border-ws-text" : "border-ws-line"
              }`}
            >
              <span
                className="block size-5 rounded-full"
                style={{ background: `var(--color-wire-${color})` }}
              />
            </button>
          ))}
        </fieldset>
        <button type="button" onClick={() => removeWire(selection.index)} className={barButton}>
          <Trash2 className="size-4" aria-hidden="true" />
          {t("selection.deleteWire")}
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2 lg:flex-nowrap lg:gap-3">
      <p className="text-sm text-ws-muted lg:sr-only xl:not-sr-only xl:text-xs xl:leading-snug">
        {hint ?? (
          <>
            {t("canvas.hint")} <span className="sr-only">{t("canvas.keyboardHint")}</span>
          </>
        )}
      </p>
      <button type="button" onClick={() => setConnectFrom("")} className={barButton}>
        <Cable className="size-4" aria-hidden="true" />
        {t("selection.connect")}
      </button>
    </div>
  );
}

/** Wiring without precise tapping: pick two pins from lists. Works with keyboard and screen readers. */
function ConnectForm({
  initialComponent,
  parts,
  boardPins,
  typeOf,
  onClose,
}: {
  initialComponent: string;
  parts: ReadonlyMap<string, WorkspacePart>;
  boardPins: string[];
  typeOf: PinTypeOf;
  onClose: () => void;
}) {
  const t = useTranslations("workspace.connect");
  const netlist = useWorkspace((s) => s.netlist);
  const connect = useWorkspace((s) => s.connect);
  const firstPin = (id: string) => {
    const c = netlist.components.find((k) => k.id === id);
    const pin = c ? parts.get(c.part)?.pins[0]?.id : undefined;
    return pin ? `${id}|${pin}` : "";
  };
  const [from, setFrom] = useState(initialComponent ? firstPin(initialComponent) : "");
  const [to, setTo] = useState("");
  const formId = useId();

  const options = (
    <>
      <option value="">{t("choose")}</option>
      {/* No Uno on the first-circuit bench: then it has no pins to offer. */}
      {boardPins.length > 0 && (
        <optgroup label="Arduino Uno (uno)">
          {boardPins.map((pin) => (
            <option key={pin} value={`${BOARD_ID}|${pin}`}>
              {`uno · ${pin}`}
            </option>
          ))}
        </optgroup>
      )}
      {netlist.components.map((c) => {
        const info = parts.get(c.part);
        return (
          <optgroup key={c.id} label={`${info?.name ?? c.part} (${c.id})`}>
            {info?.pins.map((p) => (
              <option key={p.id} value={`${c.id}|${p.id}`}>
                {`${c.id} · ${p.label}`}
              </option>
            ))}
          </optgroup>
        );
      })}
    </>
  );

  const parse = (v: string) => {
    const [c, pin] = v.split("|");
    return c && pin ? { c, pin } : null;
  };
  const a = parse(from);
  const b = parse(to);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!a || !b) return;
    connect(a, b, typeOf);
    onClose();
  };

  const selectClass =
    "min-h-11 w-full rounded-input border border-ws-line bg-ws-panel-2 px-2 text-sm text-ws-text sm:w-56";
  return (
    <form onSubmit={submit} className="flex flex-wrap items-end gap-2" aria-label={t("title")}>
      <div className="flex flex-col gap-1">
        <label htmlFor={`${formId}-from`} className="text-xs text-ws-muted">
          {t("from")}
        </label>
        <select
          id={`${formId}-from`}
          value={from}
          onChange={(e) => setFrom(e.target.value)}
          className={selectClass}
          dir="ltr"
        >
          {options}
        </select>
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor={`${formId}-to`} className="text-xs text-ws-muted">
          {t("to")}
        </label>
        <select
          id={`${formId}-to`}
          value={to}
          onChange={(e) => setTo(e.target.value)}
          className={selectClass}
          dir="ltr"
        >
          {options}
        </select>
      </div>
      <button
        type="submit"
        disabled={!a || !b || from === to}
        className="inline-flex min-h-11 items-center gap-2 rounded-button bg-lime px-4 text-sm font-semibold text-ink disabled:opacity-40"
      >
        {t("add")}
      </button>
      <button type="button" onClick={onClose} className={barButton}>
        {t("close")}
      </button>
    </form>
  );
}
