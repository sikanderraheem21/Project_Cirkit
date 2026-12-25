"use client";

import { useTranslations } from "next-intl";
import type { Machine } from "@/lib/arena/machines";

/** The pins each kit uses, in the order a student meets them in the program. */
const PINS = {
  sumo: ["d2", "d3", "d4", "d5", "d6", "d7", "d8", "d9", "d13", "a0", "a1"],
  drone: ["d3", "d9", "d10", "d11", "d7", "d8", "a0", "a1", "a2", "a3", "a4", "a5"],
} as const;

/** The machine comes ready wired, so this is a map to read, not something to build. */
export function WiringCard({ machine }: { machine: Machine }) {
  const t = useTranslations("arena.wiring");
  return (
    <section aria-labelledby="arena-wiring-title" className="flex flex-col gap-3">
      <div>
        <h2 id="arena-wiring-title" className="eyebrow !text-ws-muted">
          {t("title")}
        </h2>
        <p className="mt-1 text-sm text-ws-muted">{t("intro")}</p>
      </div>
      <table className="w-full text-start text-sm">
        <thead className="text-xs text-ws-muted">
          <tr>
            <th scope="col" className="w-16 py-1 text-start font-medium">
              {t("pin")}
            </th>
            <th scope="col" className="py-1 text-start font-medium">
              {t("part")}
            </th>
          </tr>
        </thead>
        <tbody>
          {PINS[machine].map((pin) => (
            <tr key={pin} className="border-t border-ws-line">
              <th scope="row" className="py-2 text-start font-mono font-medium text-lime" dir="ltr">
                {pin.toUpperCase()}
              </th>
              <td className="py-2">
                {machine === "sumo"
                  ? t(`sumo.${pin as (typeof PINS.sumo)[number]}`)
                  : t(`drone.${pin as (typeof PINS.drone)[number]}`)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="rounded-input border border-ws-line bg-ws-panel p-3 text-sm text-ws-muted">
        {t(`${machine}.note`)}
      </p>
    </section>
  );
}
