/**
 * Cirkit logo: rounded square (radius 7 of 28) with a lightning bolt.
 * On light backgrounds: ink square + lime bolt. On dark: lime square + ink bolt.
 */
export function LogoMark({ size = 28, onDark = false }: { size?: number; onDark?: boolean }) {
  const square = onDark ? "#C8F04A" : "#15181B";
  const bolt = onDark ? "#15181B" : "#C8F04A";
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" aria-hidden="true" focusable="false">
      <rect width="28" height="28" rx="7" fill={square} />
      <path d="M15.5 5 8.5 15.5h5L12 23l7.5-11h-5.2L15.5 5Z" fill={bolt} />
    </svg>
  );
}

export function Logo({ onDark = false }: { onDark?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2" dir="ltr">
      <LogoMark onDark={onDark} />
      <span
        className={`font-display text-xl font-bold tracking-tight ${onDark ? "text-white" : "text-ink"}`}
      >
        Cirkit
      </span>
    </span>
  );
}
