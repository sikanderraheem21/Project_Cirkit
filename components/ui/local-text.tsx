import type { ElementType } from "react";
import { isFallback, pick, type Localized } from "@/lib/i18n/localized";

/**
 * Renders localized content. When Urdu is missing and English is shown instead,
 * marks it lang="en" dir="ltr" so it gets the Latin font and reads left to right.
 */
export function LocalText({
  text,
  locale,
  as: Tag = "span",
  className,
}: {
  text: Localized;
  locale: string;
  as?: ElementType;
  className?: string;
}) {
  const fallback = isFallback(text, locale);
  return (
    <Tag className={className} {...(fallback ? { lang: "en", dir: "ltr" } : {})}>
      {pick(text, locale)}
    </Tag>
  );
}
