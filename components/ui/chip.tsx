import type { ReactNode } from "react";

export type ChipTone = "info" | "warn" | "success" | "neutral" | "lime";

const tones: Record<ChipTone, string> = {
  info: "bg-info-bg text-info-fg",
  warn: "bg-warn-bg text-warn-fg",
  success: "bg-success-bg text-success-fg",
  neutral: "border border-border-input bg-surface text-muted",
  lime: "bg-lime text-ink",
};

/** Small status pill using the info / warn / success colour pairs. */
export function Chip({
  tone = "neutral",
  icon,
  children,
  className = "",
}: {
  tone?: ChipTone;
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[13px] leading-none font-medium ${tones[tone]} ${className}`}
    >
      {icon}
      {children}
    </span>
  );
}
