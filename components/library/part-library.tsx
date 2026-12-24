"use client";

import * as ToggleGroup from "@radix-ui/react-toggle-group";
import { Search, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useDeferredValue, useMemo, useState } from "react";
import { localeDirection, type Locale } from "@/i18n/routing";
import { PART_CATEGORIES, type PartCategory } from "@/lib/parts/categories";
import { filterParts, type PartCardData } from "@/lib/parts/search";
import { PartCard } from "./part-card";

type CategoryFilter = PartCategory | "all";
const FILTERS: readonly CategoryFilter[] = ["all", ...PART_CATEGORIES];

export function PartLibrary({ parts, inProject }: { parts: PartCardData[]; inProject: string[] }) {
  const t = useTranslations("library");
  const dir = localeDirection(useLocale() as Locale);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<CategoryFilter>("all");
  const deferredQuery = useDeferredValue(query);

  const projectSet = useMemo(() => new Set(inProject), [inProject]);
  const visible = useMemo(
    () => filterParts(parts, { query: deferredQuery, category }),
    [parts, deferredQuery, category],
  );

  function reset() {
    setQuery("");
    setCategory("all");
  }

  return (
    <div>
      <div className="relative">
        <label htmlFor="part-search" className="sr-only">
          {t("searchLabel")}
        </label>
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute start-3.5 top-1/2 size-5 -translate-y-1/2 text-muted"
        />
        <input
          id="part-search"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("searchPlaceholder")}
          autoComplete="off"
          enterKeyHint="search"
          className="min-h-12 w-full rounded-input border border-border-input bg-surface ps-11 pe-11 text-base placeholder:text-muted/80"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery("")}
            aria-label={t("clearSearch")}
            className="absolute end-1 top-1/2 inline-flex size-11 -translate-y-1/2 items-center justify-center rounded-input text-muted hover:text-ink"
          >
            <X aria-hidden="true" className="size-5" />
          </button>
        )}
      </div>

      {/* Scrolls sideways on small phones instead of wrapping into many rows. */}
      <div className="-mx-4 mt-4 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
        <ToggleGroup.Root
          type="single"
          dir={dir}
          value={category}
          onValueChange={(v) => v && setCategory(v as CategoryFilter)}
          aria-label={t("filterLabel")}
          className="flex w-max gap-2 sm:w-auto sm:flex-wrap"
        >
          {FILTERS.map((f) => (
            <ToggleGroup.Item
              key={f}
              value={f}
              className="min-h-11 shrink-0 rounded-full border border-border-input bg-surface px-4 text-sm font-medium text-ink transition-colors hover:border-ink data-[state=on]:border-ink data-[state=on]:bg-ink data-[state=on]:text-white"
            >
              {t(`categories.${f}`)}
            </ToggleGroup.Item>
          ))}
        </ToggleGroup.Root>
      </div>

      <p className="mt-4 font-mono text-[13px] text-muted" aria-live="polite">
        {t("count", { count: visible.length })}
      </p>

      {visible.length > 0 ? (
        <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
          {visible.map((part) => (
            <li key={part.slug}>
              <PartCard part={part} inProject={projectSet.has(part.slug)} />
            </li>
          ))}
        </ul>
      ) : (
        <div className="mt-3 rounded-card border border-dashed border-border-input bg-surface p-8 text-center">
          <p className="text-muted">{t("noResults")}</p>
          <button
            type="button"
            onClick={reset}
            className="mt-3 min-h-11 rounded-button border border-ink px-4 text-sm font-semibold"
          >
            {t("clear")}
          </button>
        </div>
      )}
    </div>
  );
}
