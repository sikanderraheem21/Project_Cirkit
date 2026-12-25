"use client";

import { useState } from "react";
import type { Point } from "@/lib/marketplace/filter";
import { roundCoordinate } from "@/lib/marketplace/limits";

export type HereState = "idle" | "locating" | "failed";

/**
 * The viewer's location for "near me", rounded to about 1 km the moment it arrives. It stays in
 * the browser: distances are worked out on the phone, never sent to the server.
 */
export function useHere() {
  const [here, setHere] = useState<Point | null>(null);
  const [state, setState] = useState<HereState>("idle");

  function locate(onFail: () => void) {
    if (here || state === "locating") return;
    if (!("geolocation" in navigator)) {
      setState("failed");
      return onFail();
    }
    setState("locating");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setHere({
          latitude: roundCoordinate(coords.latitude),
          longitude: roundCoordinate(coords.longitude),
        });
        setState("idle");
      },
      () => {
        setState("failed");
        onFail();
      },
      { enableHighAccuracy: false, timeout: 15_000, maximumAge: 600_000 },
    );
  }

  return { here, state, locate };
}
