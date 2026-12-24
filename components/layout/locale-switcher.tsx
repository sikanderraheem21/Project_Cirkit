"use client";

import * as ToggleGroup from "@radix-ui/react-toggle-group";
import { useLocale, useTranslations } from "next-intl";
import { useTransition } from "react";
import { usePathname, useRouter } from "@/i18n/navigation";
import { routing, type Locale } from "@/i18n/routing";

// Each language is named in its own script, so it reads correctly whatever the UI language is.
const LABELS: Record<Locale, string> = { en: "English", ur: "اردو" };

export function LocaleSwitcher({ onDark = false }: { onDark?: boolean }) {
  const t = useTranslations("common");
  const locale = useLocale() as Locale;
  const pathname = usePathname();
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function change(next: string) {
    if (!next || next === locale) return;
    startTransition(() => router.replace(pathname, { locale: next as Locale }));
  }

  const frame = onDark ? "border-ws-line bg-ws-panel-2" : "border-border-input bg-surface";
  const idle = onDark ? "text-ws-muted hover:text-ws-text" : "text-muted hover:text-ink";

  return (
    <ToggleGroup.Root
      type="single"
      value={locale}
      onValueChange={change}
      aria-label={t("language")}
      aria-busy={pending}
      className={`inline-flex rounded-full border p-1 ${frame}`}
    >
      {routing.locales.map((l) => (
        <ToggleGroup.Item
          key={l}
          value={l}
          lang={l}
          className={`min-h-9 min-w-11 rounded-full px-3 text-sm font-medium transition-colors data-[state=on]:bg-lime data-[state=on]:text-ink ${idle}`}
        >
          {LABELS[l]}
        </ToggleGroup.Item>
      ))}
    </ToggleGroup.Root>
  );
}
