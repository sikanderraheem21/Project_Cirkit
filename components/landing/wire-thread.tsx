"use client";

import { useEffect, useRef } from "react";
import { clamp01, easeInOut, lerp, segment } from "@/lib/landing/motion";
import {
  type Point as ArtPoint,
  WIRE_CORE,
  WIRE_LENGTH,
  WIRE_SEGMENTS,
  WIRE_STROKE,
} from "@/lib/landing/wire";
import { CIRCUIT, UNWIND_START } from "./hero-scene";

// The thread: the hero circuit's jumper wire travelling through the page. It is never a trail. One
// path runs from the hero wire to the closing wire:
//
//   the hero wire (from the end far from the margin, round the U, to the end near it) → a curve
//   out of that end → the How it works line beside 01–04 → down the margin, across to the other
//   margin while the two phones pass, and back → a curve into the closing wire → the closing wire.
//
// Only a stretch of it shows, always as thick as the hero wire, and the scroll slides that stretch
// along the path. When the hero ends, the stretch is the whole wire; it crawls out of its end and
// lands as the How it works line, which takes over while you read the steps. When How it works
// ends, the line leaves: the stretch slides down the margin, its head held at one height on
// screen, and grows back into a whole wire as it draws the closing one, which then takes over,
// gets its parts and lights its LED. Scrolling back reverses all of it.
//
// The margin is on the left in English and on the right in Urdu; everything is measured from the
// page, so the thread follows. The stroke's width is published as --thread-width, so the How it
// works line and the closing wire are drawn at the same thickness. Reduced motion: no thread.

type Point = { x: number; y: number };
const at = ({ x, y }: Point) => `${x.toFixed(1)} ${y.toFixed(1)}`;

/** Radius of the corner where the thread turns from the margin toward the closing wire. */
const TURN = 48;
/** Half the height of each S-curve where the thread crosses to the other margin and back. */
const BEND = 80;
/** Scroll each crossing takes, per pixel of its length: slow enough to watch it cross. */
const CROSSING_PACE = 0.55;

/** The How it works line that is showing at this width (the desktop rail or the phone route). */
function visibleTarget(page: ParentNode): HTMLElement | null {
  for (const element of page.querySelectorAll<HTMLElement>("[data-thread-target]")) {
    if (element.getClientRects().length > 0) return element;
  }
  return null;
}

function unit(from: Point, to: Point): Point {
  const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  return { x: (to.x - from.x) / length, y: (to.y - from.y) / length };
}

/**
 * The wire as path segments mapped to the screen, forwards or backwards (no move command), with
 * where it starts and ends and the direction of travel at each.
 */
function wireOnScreen(toScreen: (point: ArtPoint) => Point, reverse: boolean) {
  const parts = reverse
    ? [...WIRE_SEGMENTS].reverse().map((part) => [...part].reverse().map(toScreen))
    : WIRE_SEGMENTS.map((part) => part.map(toScreen));
  let d = "";
  for (const part of parts) {
    const [a, b, c, e] = part;
    if (!a || !b) continue;
    d += c && e ? `C${at(b)} ${at(c)} ${at(e)}` : `L${at(b)}`;
  }
  const first = parts[0] ?? [];
  const last = parts[parts.length - 1] ?? [];
  const start = first[0];
  const end = last[last.length - 1];
  const afterStart = first[1];
  const beforeEnd = last[last.length - 2];
  if (!start || !end || !afterStart || !beforeEnd) return null;
  return { d, start, end, startDir: unit(start, afterStart), endDir: unit(beforeEnd, end) };
}

function screenOf(ctm: DOMMatrix) {
  return (x: number, y: number): Point => ({
    x: ctm.a * x + ctm.c * y + ctm.e,
    y: ctm.b * x + ctm.d * y + ctm.f,
  });
}

export function WireThread({ progress }: { progress: number }) {
  const line = useRef<SVGPathElement>(null);
  const core = useRef<SVGPathElement>(null);
  const measure = useRef<SVGPathElement>(null);
  const latest = useRef(progress);
  const redraw = useRef<() => void>(() => {});

  useEffect(() => {
    let frame = 0;
    const root = document.documentElement;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let travelling: HTMLElement | null = null;
    const setTravelling = (element: HTMLElement | null) => {
      if (travelling && travelling !== element) delete travelling.dataset.thread;
      if (element) element.dataset.thread = "travelling";
      travelling = element;
    };
    const setEnd = (end: HTMLElement | null, state: "drawing" | "drawn" | null) => {
      if (!end) return;
      if (state) end.dataset.thread = state;
      else delete end.dataset.thread;
    };
    const hide = () => {
      if (line.current) line.current.style.display = "none";
      if (core.current) core.current.style.display = "none";
    };

    const draw = () => {
      frame = 0;
      const path = line.current;
      const inner = core.current;
      const ruler = measure.current;
      if (!path || !inner || !ruler) return;
      // This page's own markers: Next keeps earlier pages in the document, hidden (its
      // "preserving UI state" guide, read 12/25), and a hidden Home has the same ones.
      const page: ParentNode = path.closest("main") ?? document;
      const end = page.querySelector<HTMLElement>("[data-thread-end]");
      const heroCtm = page.querySelector<SVGSVGElement>("[data-wire-scene]")?.getScreenCTM();
      const target = visibleTarget(page);
      if (reducedMotion.matches || !heroCtm || !target) {
        hide();
        setTravelling(null);
        setEnd(end, null);
        root.style.removeProperty("--thread-width");
        return;
      }

      // One thickness everywhere: the hero wire's stroke.
      const width = Math.max(5, WIRE_STROKE * CIRCUIT.scale * heroCtm.a);
      root.style.setProperty("--thread-width", `${width.toFixed(2)}px`);

      const viewport = window.innerHeight;
      const rail = target.getBoundingClientRect();
      const railX = rail.left + rail.width / 2;
      const railTop = { x: railX, y: rail.top };
      const railBottom = { x: railX, y: rail.bottom };

      // 1. The hero wire, ending at the end nearer the margin, and the curve out of it onto the
      // top of the line.
      const heroScreen = screenOf(heroCtm);
      const toHero = ([lx, ly]: ArtPoint) =>
        heroScreen(
          CIRCUIT.x + (lx - 256) * CIRCUIT.scale,
          CIRCUIT.y + (ly - 256) * CIRCUIT.scale,
        );
      const hero = wireOnScreen(toHero, railX < toHero([256, 256]).x);
      if (!hero) return;
      const out = { x: hero.end.x + hero.endDir.x * 160, y: hero.end.y + hero.endDir.y * 160 };
      const onto = { x: railX, y: rail.top - Math.max(120, (rail.top - hero.end.y) * 0.5) };
      const toRail = `M${at(hero.start)}${hero.d}C${at(out)} ${at(onto)} ${at(railTop)}`;
      ruler.setAttribute("d", toRail);
      const railStart = ruler.getTotalLength();
      const railEnd = railStart + rail.height;

      // 2. Down the margin and into the closing wire, when there is one.
      let d = `${toRail}L${at(railBottom)}`;
      let pastRail = 0;
      let closingLength = 0;
      let leaving = 0;
      const endSvg = end?.querySelector("svg");
      const endCtm = endSvg?.getScreenCTM();
      const endScreen = endCtm ? screenOf(endCtm) : null;
      const toEnd = endScreen ? ([lx, ly]: ArtPoint) => endScreen(lx, ly) : null;
      const closing = toEnd ? wireOnScreen(toEnd, railX > toEnd([256, 256]).x) : null;
      if (endSvg && endCtm && closing) {
        const arrive = closing.start;
        // Which way the closing wire is from the margin.
        const side = arrive.x >= railX ? 1 : -1;
        // Turn above the closing card's words when the circuit sits beside them (desktop);
        // otherwise just above the circuit, which sits under them (phones).
        const title = page.querySelector("#turn-title")?.getBoundingClientRect();
        const art = endSvg.getBoundingClientRect();
        const beside = title ? art.left > title.right || art.right < title.left : false;
        const turnY = beside && title ? Math.min(arrive.y - 70, title.top - 44) : arrive.y - 70;
        const down = Math.max(rail.bottom, turnY - TURN);
        // The weave: past a section marked data-thread-swing the thread runs down the other margin,
        // crossing in one S-curve in the empty gaps above and below it, then back.
        const swing = page.querySelector("[data-thread-swing]")?.getBoundingClientRect();
        const farX = root.clientWidth - railX;
        let margin = `L${at({ x: railX, y: down })}`;
        const weaves = !!swing && swing.top - BEND > rail.bottom && swing.bottom + BEND < down;
        if (swing && weaves) {
          margin =
            `L${at({ x: railX, y: swing.top - BEND })}` +
            `C${at({ x: railX, y: swing.top })} ${at({ x: farX, y: swing.top })} ${at({ x: farX, y: swing.top + BEND })}` +
            `L${at({ x: farX, y: swing.bottom - BEND })}` +
            `C${at({ x: farX, y: swing.bottom })} ${at({ x: railX, y: swing.bottom })} ${at({ x: railX, y: swing.bottom + BEND })}` +
            `L${at({ x: railX, y: down })}`;
        }
        const toTurn = `${toRail}L${at(railBottom)}${margin}`;
        ruler.setAttribute("d", toTurn);
        const turnStart = ruler.getTotalLength();
        const run =
          side > 0
            ? Math.max(railX + TURN, arrive.x - 140)
            : Math.min(railX - TURN, arrive.x + 140);
        const into = {
          x: arrive.x - closing.startDir.x * 70,
          y: arrive.y - closing.startDir.y * 70,
        };
        d =
          `${toTurn}Q${at({ x: railX, y: turnY })} ${at({ x: railX + side * TURN, y: turnY })}` +
          `L${at({ x: run, y: turnY })}C${at({ x: run + side * 70, y: turnY })} ${at(into)} ${at(arrive)}` +
          closing.d;
        closingLength = WIRE_LENGTH * endCtm.a;
        path.setAttribute("d", d);
        pastRail = Math.max(0, path.getTotalLength() - railEnd);

        // The head. Each piece of the way takes a share of the scroll: a straight run as much as it
        // drops (so the head stays at the pen's height: on desktop where the sticky line's bottom
        // sits, so it only leaves once the line moves on; on phones three quarters down), each
        // crossing more than its small drop so it is not rushed (the straight run after it wins the
        // time back), and the last run into the wire half its length. If the page ends sooner,
        // every share shrinks so the wire is always whole by the end.
        const pen =
          target.dataset.threadTarget === "desktop"
            ? viewport * 0.5 - 144 + rail.height
            : viewport * 0.72;
        const marginLength = turnStart - railEnd;
        const pieces: [length: number, scroll: number][] = [];
        if (swing && weaves) {
          const before = swing.top - BEND - rail.bottom;
          const alongside = swing.bottom - swing.top - 2 * BEND;
          const after = down - (swing.bottom + BEND);
          const curve = Math.max(0, (marginLength - before - alongside - after) / 2);
          const crossing = Math.max(2 * BEND, curve * CROSSING_PACE);
          const extra = crossing - 2 * BEND;
          pieces.push(
            [before, before],
            [curve, crossing],
            [alongside, Math.max(alongside * 0.4, alongside - extra)],
            [curve, crossing],
            [after, Math.max(after * 0.4, after - extra)],
          );
        } else pieces.push([marginLength, marginLength]);
        const last = pastRail - marginLength;
        pieces.push([last, last * 0.5]);

        const scrolled = Math.max(0, pen - rail.bottom);
        const available = root.scrollHeight - viewport - (window.scrollY - scrolled);
        const planned = pieces.reduce((sum, [, scroll]) => sum + scroll, 0);
        const squeeze = planned > 0 ? Math.min(1, Math.max(1, available) / planned) : 1;
        let left = scrolled;
        for (const [length, scroll] of pieces) {
          const share = scroll * squeeze;
          if (left < share) {
            leaving += share > 0 ? length * (left / share) : length;
            break;
          }
          left -= share;
          leaving += length;
        }
        leaving = Math.min(pastRail, leaving);
      } else {
        path.setAttribute("d", d);
      }
      const total = path.getTotalLength();

      // Which stretch shows.
      const unwind = segment(latest.current, UNWIND_START, 1);
      // 0 while the line is below the fold, 1 once its top reaches 40 % of the screen.
      const travel = clamp01((viewport * 0.92 - rail.top) / (viewport * 0.52));
      // The phone route runs the whole list; arriving and leaving, the stretch covers a screen.
      const shownLine = Math.min(rail.height, viewport);
      const wireLength = WIRE_LENGTH * CIRCUIT.scale * heroCtm.a;
      let tail = 0;
      let head = 0;
      if (unwind > 0 && travel < 1) {
        // Out of the hero: while pinned the wire crawls one wire-length out of its end, keeping
        // its length; as the line arrives the stretch travels on and becomes exactly the line.
        const bridge = Math.max(0, railStart - wireLength);
        const pinned = easeInOut(unwind);
        const arrived = easeInOut(travel);
        const lead = Math.min(bridge, wireLength);
        tail = wireLength * pinned + bridge * arrived;
        head = wireLength + lead * pinned + (bridge + shownLine - lead) * arrived;
      } else if (unwind >= 1 && leaving > 0) {
        // Down the page: the stretch leaves the line and grows back into a whole wire.
        head = railEnd + leaving;
        tail = Math.max(railStart, head - lerp(shownLine, closingLength, leaving / pastRail));
      }

      const drawn = closingLength > 0 && leaving >= pastRail - 0.5;
      setEnd(end, drawn ? "drawn" : "drawing");
      // The line stays away while the stretch is anywhere but on it.
      setTravelling(head - tail > 0.5 || drawn ? target : null);
      if (head - tail <= 0.5 || drawn) {
        hide();
        return;
      }
      inner.setAttribute("d", d);
      for (const stroke of [path, inner]) {
        stroke.style.strokeDasharray = `${head - tail} ${total + 20}`;
        stroke.style.strokeDashoffset = `${-tail}`;
        stroke.style.display = "";
      }
      path.style.strokeWidth = `${width}`;
      inner.style.strokeWidth = `${(width * WIRE_CORE) / WIRE_STROKE}`;
    };

    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(draw);
    };
    redraw.current = schedule;
    schedule();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    reducedMotion.addEventListener("change", schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      reducedMotion.removeEventListener("change", schedule);
      setTravelling(null);
      root.style.removeProperty("--thread-width");
    };
  }, []);

  useEffect(() => {
    latest.current = progress;
    redraw.current();
  }, [progress]);

  return (
    <svg
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-30 size-full overflow-visible motion-reduce:hidden"
    >
      {/* Measures lengths along the path (up to the line, up to the turn); never painted. */}
      <path ref={measure} fill="none" stroke="none" />
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path ref={line} style={{ display: "none" }} className="stroke-ink" />
        <path ref={core} style={{ display: "none" }} className="stroke-lime" />
      </g>
    </svg>
  );
}
