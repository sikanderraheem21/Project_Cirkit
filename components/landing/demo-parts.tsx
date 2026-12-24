import type { ReactNode } from "react";
import { type ButtonVariant, buttonClasses } from "@/components/ui/button";

// Shared pieces for the demos. Demos are pictures of the app, not the app: the markup inside is
// hidden from assistive tech and never focusable, and the figure's label says what the demo shows.

/** Where `progress` (0 to 1) sits within one beat of a demo that runs from `from` to `to`. */
export const beat = (progress: number, from: number, to: number) =>
  Math.min(1, Math.max(0, (progress - from) / (to - from)));

/** The line above a scroll-played demo: how to start, keep going, or what just happened. */
export const scrollHint = (
  progress: number,
  lines: { start: string; more: string; done: string },
) => (progress >= 1 ? lines.done : progress > 0 ? lines.more : lines.start);

export function DemoStage({ label, children }: { label: string; children: ReactNode }) {
  return (
    <figure aria-label={label} className="relative mx-auto w-full max-w-md">
      <div aria-hidden="true" className="pointer-events-none grid gap-3 select-none">
        {children}
      </div>
    </figure>
  );
}

/**
 * A demo the page plays as the visitor scrolls (How it works): a caption saying where it is, and
 * the picture below, drawn from a 0-to-1 progress the caller owns.
 */
export function ScrollStage({
  label,
  hint,
  done,
  children,
}: {
  label: string;
  hint: string;
  done: boolean;
  children: ReactNode;
}) {
  return (
    <figure aria-label={label} className="relative mx-auto w-full max-w-md">
      <figcaption
        className={`mb-3 text-center font-semibold ${done ? "text-success-fg" : "text-muted"}`}
      >
        {hint}
      </figcaption>
      <div aria-hidden="true" className="pointer-events-none grid gap-3 select-none">
        {children}
      </div>
    </figure>
  );
}

/** A card as the app draws it. Nothing is clipped, so chips can float over its edges. */
export function DemoCard({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`rounded-card border border-line bg-surface p-4 sm:p-5 ${className}`}>
      {children}
    </div>
  );
}

/** A picture of a button; `pressed` shrinks it a little, as a finger would. */
export function ButtonPicture({
  children,
  pressed,
  variant = "primary",
  className = "",
}: {
  children: ReactNode;
  pressed: boolean;
  variant?: ButtonVariant;
  className?: string;
}) {
  return (
    <span
      style={pressed ? { scale: "0.96", filter: "brightness(0.88)" } : undefined}
      className={buttonClasses(variant, `transition-[scale,filter] duration-100 ${className}`)}
    >
      {children}
    </span>
  );
}

/** A text field picture: its label, what has been typed so far, and a caret while typing. */
export function FieldPicture({
  label,
  value,
  typing,
}: {
  label: string;
  value: string;
  typing: boolean;
}) {
  return (
    <div className="grid gap-1.5">
      <span className="font-semibold">{label}</span>
      <span
        className={`flex min-h-11 items-center rounded-input border bg-surface px-3 py-2 ${
          typing ? "border-ink ring-2 ring-focus/30" : "border-border-input"
        }`}
      >
        {value}
        {typing ? (
          <span className="ms-px inline-block h-5 w-0.5 bg-ink motion-safe:animate-[caret_1s_steps(1)_infinite]" />
        ) : null}
      </span>
    </div>
  );
}

/** A label floating over a card's edge, popping in at `shown` (0 to 1, eased by the caller). */
export function FloatingChip({
  shown,
  children,
  className = "",
}: {
  shown: number;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      style={{ opacity: Math.min(1, shown), scale: `${0.6 + 0.4 * shown}` }}
      className={`absolute z-10 inline-flex items-center gap-1.5 rounded-full border-2 border-ink bg-lime px-3 py-1 text-sm font-semibold text-ink ${className}`}
    >
      {children}
    </span>
  );
}
