"use client";

import { LocateFixed, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { roundCoordinate } from "@/lib/marketplace/limits";

export type Coordinates = { latitude: number; longitude: number };

type Props = { coords: Coordinates | null; onChange: (coords: Coordinates | null) => void };

/** Optional. The point is rounded to about 1 km the moment it arrives; the exact one is never kept. */
export function LocationPicker({ coords, onChange }: Props) {
  const t = useTranslations("marketplace.form");
  const [state, setState] = useState<"idle" | "locating" | "failed">("idle");

  function locate() {
    if (!("geolocation" in navigator)) return setState("failed");
    setState("locating");
    navigator.geolocation.getCurrentPosition(
      ({ coords: c }) => {
        onChange({
          latitude: roundCoordinate(c.latitude),
          longitude: roundCoordinate(c.longitude),
        });
        setState("idle");
      },
      () => setState("failed"),
      { enableHighAccuracy: false, timeout: 15_000, maximumAge: 600_000 },
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <span className="font-semibold">{t("location")}</span>
      {coords ? (
        <div className="flex flex-wrap items-center gap-3">
          <p
            className="rounded-input bg-success-bg px-3 py-2 text-sm text-success-fg"
            role="status"
          >
            {t("locationAdded")}
          </p>
          <Button variant="secondary" onClick={() => onChange(null)}>
            <X aria-hidden="true" className="size-4" />
            {t("removeLocation")}
          </Button>
        </div>
      ) : (
        <Button
          variant="secondary"
          className="w-fit"
          onClick={locate}
          disabled={state === "locating"}
        >
          <LocateFixed aria-hidden="true" className="size-4" />
          {state === "locating" ? t("locating") : t("useLocation")}
        </Button>
      )}
      <p className="text-sm text-muted" role={state === "failed" ? "status" : undefined}>
        {state === "failed" ? t("locationFailed") : t("locationHint")}
      </p>
    </div>
  );
}
