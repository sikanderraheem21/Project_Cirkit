"use client";

import { useTranslations } from "next-intl";

export const RIVALS = ["bulldozer", "ninja"] as const;
export type Rival = (typeof RIVALS)[number];

/** Who to fight. Each rival is a real Arduino program too, on its own simulated Uno. */
export function RivalPicker({
  rival,
  onChange,
  disabled,
}: {
  rival: Rival;
  onChange: (rival: Rival) => void;
  /** A match is on: the rival cannot change in the middle of it. */
  disabled: boolean;
}) {
  const t = useTranslations("arena.rival");
  return (
    <section
      aria-labelledby="arena-rival-title"
      className="rounded-input border border-ws-line bg-ws-panel p-3"
    >
      <h2 id="arena-rival-title" className="eyebrow !text-ws-muted">
        {t("label")}
      </h2>
      <div role="radiogroup" aria-labelledby="arena-rival-title" className="mt-2 flex gap-2">
        {RIVALS.map((r) => (
          <button
            key={r}
            type="button"
            role="radio"
            aria-checked={rival === r}
            disabled={disabled}
            onClick={() => onChange(r)}
            className={`min-h-11 flex-1 rounded-input border px-3 py-2 text-start text-sm disabled:opacity-60 ${
              rival === r ? "border-lime bg-ws-panel-2" : "border-ws-line hover:bg-ws-panel-2"
            }`}
          >
            <span className="flex items-center gap-2 font-semibold">
              <span className="size-3 rounded-full bg-led-on" aria-hidden="true" />
              {t(r)}
            </span>
            <span className="mt-0.5 block text-xs text-ws-muted">{t(`${r}Hint`)}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
