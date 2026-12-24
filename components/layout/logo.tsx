type BrandProps = {
  /** Width in CSS pixels. The artwork keeps its original aspect ratio. */
  size?: number;
  onDark?: boolean;
  className?: string;
  /** Pass an empty label for artwork inside an already named link. */
  label?: string;
};

type ArtworkProps = BrandProps & { kind: "mark" | "wordmark" | "motion" };

function Artwork({ kind, size, onDark, className, label = "Cirkit" }: ArtworkProps) {
  const theme = onDark ? "dark" : "light";
  const moving = kind === "motion";
  const compact = kind === "mark";
  const width = size ?? (compact ? 28 : moving ? 320 : 108);
  const ratio = compact ? 1 : moving ? 9 / 16 : 162 / 462;
  const source = `/brand/${compact ? "mark" : "wordmark"}/${theme}.svg`;

  return (
    <picture dir="ltr" className="inline-block max-w-full align-middle">
      {moving && (
        <source
          media="(prefers-reduced-motion: no-preference)"
          srcSet={`/brand/motion/${theme}.svg`}
        />
      )}
      {/* Native picture keeps the static SVG as the default for reduced motion. */}
      <img
        src={source}
        alt={label}
        width={width}
        height={Math.round(width * ratio)}
        className={`block max-w-full object-contain ${className ?? ""}`}
        style={{ aspectRatio: String(1 / ratio), height: "auto" }}
      />
    </picture>
  );
}

export function LogoMark(props: BrandProps) {
  return <Artwork {...props} kind="mark" />;
}

export function Wordmark(props: BrandProps) {
  return <Artwork {...props} kind="wordmark" />;
}

export function AnimatedLogo(props: BrandProps) {
  return <Artwork {...props} kind="motion" />;
}

export const Logo = Wordmark;
