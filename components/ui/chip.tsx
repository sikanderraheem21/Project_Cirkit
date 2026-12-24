import type { ReactNode } from "react";

export type ChipTone = "info" | "warn" | "success" | "neutral" | "lime";

const tones: Record<ChipTone, string> = {
  info: "bg-info-bg text-info-fg",
  warn: "bg-warn-bg text-warn-fg",
  success: "bg-success-bg text-success-fg",
  neutral: "border border-border-input bg-surface text-muted",
  lime: "bg-lime text-ink",
};

/**
 * Small status pill using the info / warn / success colour pairs.
 * Stays on one line by default; `wrap` lets a long label break onto two lines in narrow spaces.
 */
export function Chip({
  tone = "neutral",
  icon,
  wrap = false,
  children,
  className = "",
}: {
  tone?: ChipTone;
  icon?: ReactNode;
  wrap?: boolean;
  children: ReactNode;
  className?: string;
}) {
  const shape = wrap
    ? "max-w-full rounded-xl leading-tight"
    : "rounded-full leading-none whitespace-nowrap";
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[13px] font-medium ${shape} ${tones[tone]} ${className}`}
    >
      {icon && <span className="shrink-0">{icon}</span>}
      {children}
    </span>
  );
}
