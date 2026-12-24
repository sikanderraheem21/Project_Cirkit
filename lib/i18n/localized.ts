// Zod-free on purpose: client components use these helpers. The schema is in localized-schema.ts.

/** A piece of content in English, optionally in Urdu. Urdu falls back to English (MVP allows partial Urdu). */
export type Localized = { en: string; ur?: string };

export function pick(text: Localized, locale: string): string {
  return locale === "ur" && text.ur ? text.ur : text.en;
}

/** True when the Urdu version is missing and English is shown instead (so we can set lang="en"). */
export function isFallback(text: Localized, locale: string): boolean {
  return locale === "ur" && !text.ur;
}
