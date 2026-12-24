import type { PartCategory } from "./categories";

/** The slice of a part the library grid needs (kept small: it is sent to the browser). */
export type PartCardData = {
  slug: string;
  category: PartCategory;
  name: string;
  job: string;
  /** English name + job, so Urdu users can also search in English. */
  searchText: string;
  image: string;
  level: "beginner" | "intermediate" | "advanced";
  flagged: boolean;
  salvageable: boolean;
};

export type PartFilter = { query: string; category: PartCategory | "all" };

/** Lower-case, trim, and strip diacritics so "Résistor" and "resistor" match. */
export function normalise(text: string): string {
  return text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().trim();
}

/** Every word of the query must appear somewhere in the part's text. */
export function filterParts<T extends PartCardData>(parts: readonly T[], filter: PartFilter): T[] {
  const words = normalise(filter.query).split(/\s+/).filter(Boolean);
  return parts.filter((p) => {
    if (filter.category !== "all" && p.category !== filter.category) return false;
    if (words.length === 0) return true;
    const haystack = normalise(`${p.name} ${p.job} ${p.searchText} ${p.slug.replaceAll("-", " ")}`);
    return words.every((w) => haystack.includes(w));
  });
}
