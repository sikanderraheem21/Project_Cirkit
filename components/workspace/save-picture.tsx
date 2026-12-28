"use client";

import { Check, ImageDown, Loader2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { BOARD_ID } from "@/lib/canvas/layout";
import type { OutputState } from "@/lib/workspace/circuit";
import { savePicture, type PictureText } from "@/lib/workspace/picture";
import { useWorkspace } from "@/lib/workspace/store";
import type { WorkspacePart } from "@/lib/workspace/types";
import { CircuitDiagram } from "./circuit-diagram";

/**
 * The picture is for paper: dark lines on white. The diagram is drawn with the lab's dark-screen
 * tokens, so for the picture those tokens are given the light page's colours.
 */
const ON_PAPER = {
  "--color-ws-bg": "white",
  "--color-ws-panel": "white",
  "--color-ws-panel-2": "var(--color-paper)",
  "--color-ws-line": "var(--color-line)",
  "--color-ws-text": "var(--color-ink)",
  "--color-ws-muted": "var(--color-muted)",
} as CSSProperties;

/** A design token's colour as the page has it now, for a picture that has no stylesheet. */
const token = (style: CSSStyleDeclaration, name: string, fallback: string) =>
  style.getPropertyValue(name).trim() || fallback;

/**
 * "Save a picture": once the circuit is complete, the student keeps it as an image (the circuit
 * diagram, the project's name, the parts it needs and how to wire them). It wakes up only when `complete`, so the
 * picture is always of a circuit that works. Made on the device: nothing is uploaded.
 */
export function SavePicture({
  parts,
  outputs,
  title,
  slug,
  complete,
}: {
  parts: ReadonlyMap<string, WorkspacePart>;
  outputs: Record<string, OutputState>;
  title: string;
  slug: string;
  complete: boolean;
}) {
  const t = useTranslations("picture");
  const rtl = useLocale() === "ur";
  const netlist = useWorkspace((s) => s.netlist);
  const boardless = useWorkspace((s) => s.boardless);
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  const shot = useRef<HTMLDivElement>(null);

  const text: PictureText = useMemo(() => {
    const counts = new Map<string, number>();
    if (!boardless) counts.set("arduino-uno", 1);
    for (const c of netlist.components) counts.set(c.part, (counts.get(c.part) ?? 0) + 1);
    const nameOf = (part: string) => parts.get(part)?.name ?? part;
    /** "AA cell (+)", or "AA cell 2 (+)" when there are several: one end of a wire. */
    const end = (id: string, pin: string) => {
      if (id === BOARD_ID) return `${nameOf("arduino-uno")} (${pin})`;
      const c = netlist.components.find((k) => k.id === id);
      if (!c) return `${id} (${pin})`;
      const alike = netlist.components.filter((k) => k.part === c.part);
      const which = alike.length > 1 ? ` ${alike.indexOf(c) + 1}` : "";
      const label = parts.get(c.part)?.pins.find((k) => k.id === pin)?.label ?? pin;
      return `${nameOf(c.part)}${which} (${label})`;
    };
    return {
      title,
      sections: [
        { heading: t("need"), lines: [...counts].map(([part, n]) => `${n} × ${nameOf(part)}`) },
        {
          heading: t("steps"),
          lines: netlist.wires.map((w, i) =>
            t("join", { n: i + 1, a: end(w.from.c, w.from.pin), b: end(w.to.c, w.to.pin) }),
          ),
        },
      ],
      footer: t("footer"),
      rtl,
    };
  }, [netlist, boardless, parts, title, t, rtl]);

  // The diagram is drawn off screen for a moment, whichever view is open, and the picture is
  // made from that drawing.
  useEffect(() => {
    if (state !== "saving") return;
    const svg = shot.current?.querySelector<SVGSVGElement>("svg[data-circuit-diagram]");
    let gone = false;
    const save = async () => {
      if (!svg) return;
      const style = getComputedStyle(svg);
      await savePicture(svg, `cirkit-${slug}`, text, {
        bg: "white",
        panel: token(style, "--color-ws-panel-2", "white"),
        ink: token(style, "--color-ws-text", "black"),
        muted: token(style, "--color-ws-muted", "gray"),
        // Lime is a fill only, never words on white: the headings are ink.
        accent: token(style, "--color-ws-text", "black"),
      });
    };
    void save().then(
      () => !gone && setState("saved"),
      () => !gone && setState("idle"),
    );
    return () => {
      gone = true;
    };
  }, [state, slug, text]);

  // "Saved" goes back to the button's own words after a moment.
  useEffect(() => {
    if (state !== "saved") return;
    const id = setTimeout(() => setState("idle"), 2500);
    return () => clearTimeout(id);
  }, [state]);

  const Icon = state === "saving" ? Loader2 : state === "saved" ? Check : ImageDown;
  return (
    <>
      <button
        type="button"
        data-tour="save"
        data-testid="save-picture"
        disabled={!complete || state === "saving"}
        title={complete ? undefined : t("notYet")}
        onClick={() => setState("saving")}
        className={`inline-flex min-h-11 items-center gap-2 rounded-input px-2 text-sm lg:rounded-full lg:pe-3 ${
          complete ? "font-semibold text-lime" : "text-ws-muted opacity-60"
        }`}
      >
        <Icon
          className={`size-4 ${state === "saving" ? "animate-spin motion-reduce:animate-none" : ""}`}
          aria-hidden="true"
        />
        <span aria-live="polite">{t(state === "saved" ? "saved" : "save")}</span>
        {!complete && <span className="sr-only">{t("notYet")}</span>}
      </button>
      {state === "saving" && (
        <div
          ref={shot}
          aria-hidden="true"
          inert
          style={ON_PAPER}
          className="pointer-events-none fixed -start-[200vw] top-0 flex h-[600px] w-[800px]"
        >
          <CircuitDiagram parts={parts} outputs={outputs} />
        </div>
      )}
    </>
  );
}
