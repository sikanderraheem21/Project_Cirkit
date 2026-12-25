"use client";

import { ExternalLink } from "lucide-react";
import { useTranslations } from "next-intl";
import type { Point } from "@/lib/marketplace/filter";
import {
  TILE_SIZE,
  mapTiles,
  metersPerPixel,
  openStreetMapUrl,
  tileUrl,
} from "@/lib/marketplace/map-tiles";

const WIDTH = 512;
const HEIGHT = 288;
const ZOOM = 14;
/** Locations are rounded to about 1 km, so the map shows an area, never a pin on a door. */
const RADIUS_M = 1000;

/**
 * Where to collect a part: OpenStreetMap tiles with a shaded circle, drawn as one SVG (no map
 * library, nothing loads until the detail opens). The credit line is required by OpenStreetMap.
 */
export function AreaMap({ point, area }: { point: Point; area: string }) {
  const t = useTranslations("marketplace.detail");
  const tiles = mapTiles(point, ZOOM, WIDTH, HEIGHT);
  const radius = RADIUS_M / metersPerPixel(point.latitude, ZOOM);

  return (
    <figure className="overflow-hidden rounded-card border border-line">
      {/* Maps read left to right in every language. */}
      <div className="relative bg-line-soft" dir="ltr">
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          role="img"
          aria-label={t("mapLabel", { area })}
          className="block h-auto w-full"
        >
          {tiles.map((tile) => (
            <image
              key={`${tile.x}-${tile.y}`}
              href={tileUrl(ZOOM, tile)}
              x={tile.left}
              y={tile.top}
              width={TILE_SIZE}
              height={TILE_SIZE}
            />
          ))}
          <circle
            cx={WIDTH / 2}
            cy={HEIGHT / 2}
            r={radius}
            className="fill-lime/35 stroke-ink"
            strokeWidth={2}
          />
        </svg>
        <a
          href="https://www.openstreetmap.org/copyright"
          target="_blank"
          rel="noopener noreferrer"
          className="absolute end-0 bottom-0 bg-surface/85 px-1.5 py-0.5 text-[11px] text-ink"
        >
          © OpenStreetMap contributors
        </a>
      </div>
      <figcaption className="flex flex-col gap-2 p-3 text-sm text-muted sm:flex-row sm:items-center sm:justify-between">
        <span>{t("mapNote")}</span>
        <a
          href={openStreetMapUrl(point, ZOOM)}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 shrink-0 items-center gap-1.5 font-semibold text-ink underline"
        >
          {t("openMap")}
          <ExternalLink aria-hidden="true" className="size-4" />
        </a>
      </figcaption>
    </figure>
  );
}
