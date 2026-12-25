"use client";

import * as ToggleGroup from "@radix-ui/react-toggle-group";
import { Search, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { localeDirection, type Locale } from "@/i18n/routing";
import { LISTING_CATEGORIES, type ListingCategory } from "@/lib/marketplace/categories";
import {
  DISTANCES_KM,
  POSTED_WITHIN,
  SORTS,
  type FeedFilter,
  type Posted,
  type Sort,
} from "@/lib/marketplace/filter";
import type { HereState } from "./use-here";

type Props = {
  filter: FeedFilter;
  onChange: (filter: FeedFilter) => void;
  hereState: HereState;
  hasHere: boolean;
};

const CATEGORY_FILTERS = ["all", ...LISTING_CATEGORIES] as const;

/** Search, category chips and three simple dropdowns. The same look as the parts library. */
export function FeedFilters({ filter, onChange, hereState, hasHere }: Props) {
  const t = useTranslations("marketplace.filters");
  const tc = useTranslations("marketplace.categories");
  const dir = localeDirection(useLocale() as Locale);
  const set = (patch: Partial<FeedFilter>) => onChange({ ...filter, ...patch });

  return (
    <div className="mb-6 flex flex-col gap-4">
      <div className="relative">
        <label htmlFor="market-search" className="sr-only">
          {t("searchLabel")}
        </label>
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute start-3.5 top-1/2 size-5 -translate-y-1/2 text-muted"
        />
        <input
          id="market-search"
          type="search"
          value={filter.query}
          onChange={(e) => set({ query: e.target.value })}
          placeholder={t("searchPlaceholder")}
          autoComplete="off"
          enterKeyHint="search"
          className="min-h-12 w-full rounded-input border border-border-input bg-surface ps-11 pe-11 text-base placeholder:text-muted/80"
        />
        {filter.query && (
          <button
            type="button"
            onClick={() => set({ query: "" })}
            aria-label={t("clearSearch")}
            className="absolute end-1 top-1/2 inline-flex size-11 -translate-y-1/2 items-center justify-center rounded-input text-muted hover:text-ink"
          >
            <X aria-hidden="true" className="size-5" />
          </button>
        )}
      </div>

      {/* Scrolls sideways on small phones instead of wrapping into many rows. */}
      <div className="-mx-4 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
        <ToggleGroup.Root
          type="single"
          dir={dir}
          value={filter.category}
          onValueChange={(v) => v && set({ category: v as ListingCategory | "all" })}
          aria-label={t("categoryLabel")}
          className="flex w-max gap-2 sm:w-auto sm:flex-wrap"
        >
          {CATEGORY_FILTERS.map((c) => (
            <ToggleGroup.Item
              key={c}
              value={c}
              className="min-h-11 shrink-0 rounded-full border border-border-input bg-surface px-4 text-sm font-medium text-ink transition-colors hover:border-ink data-[state=on]:border-ink data-[state=on]:bg-ink data-[state=on]:text-white"
            >
              {c === "all" ? t("all") : tc(c)}
            </ToggleGroup.Item>
          ))}
        </ToggleGroup.Root>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <SelectField
          id="market-distance"
          label={t("distance")}
          value={filter.withinKm === null ? "any" : String(filter.withinKm)}
          onChange={(v) => set({ withinKm: v === "any" ? null : Number(v) })}
        >
          <option value="any">{t("anyDistance")}</option>
          {DISTANCES_KM.map((km) => (
            <option key={km} value={km}>
              {t("withinKm", { km })}
            </option>
          ))}
        </SelectField>
        <SelectField
          id="market-posted"
          label={t("posted")}
          value={filter.posted}
          onChange={(v) => set({ posted: v as Posted })}
        >
          <option value="any">{t("postedAny")}</option>
          {POSTED_WITHIN.map((p) => (
            <option key={p} value={p}>
              {t(`postedWithin.${p}`)}
            </option>
          ))}
        </SelectField>
        <SelectField
          id="market-sort"
          label={t("sort")}
          value={filter.sort}
          onChange={(v) => set({ sort: v as Sort })}
        >
          {SORTS.map((s) => (
            <option key={s} value={s}>
              {t(`sortBy.${s}`)}
            </option>
          ))}
        </SelectField>
      </div>

      {/* A failed lookup has already switched distance off and "nearest" back to newest. */}
      {hereState !== "idle" && !hasHere && (
        <p className="text-sm text-muted" role="status">
          {hereState === "locating" ? t("locating") : t("locationFailed")}
        </p>
      )}
    </div>
  );
}

function SelectField({
  id,
  label,
  value,
  onChange,
  children,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium text-muted">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="min-h-11 w-full rounded-input border border-border-input bg-surface px-3 text-[15px]"
      >
        {children}
      </select>
    </div>
  );
}
