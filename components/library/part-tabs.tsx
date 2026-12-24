"use client";

import * as Tabs from "@radix-ui/react-tabs";
import { useLocale, useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { localeDirection, type Locale } from "@/i18n/routing";

const TAB_IDS = ["overview", "pinout", "code"] as const;
type TabId = (typeof TAB_IDS)[number];

/** Tab panels are rendered on the server and passed in; only the switching runs in the browser. */
export function PartTabs({ panels }: { panels: Record<TabId, ReactNode> }) {
  const t = useTranslations("part");
  const dir = localeDirection(useLocale() as Locale);

  return (
    <Tabs.Root defaultValue="overview" dir={dir}>
      <Tabs.List
        aria-label={t("tabsLabel")}
        className="flex gap-1 rounded-full border border-border-input bg-surface p-1"
      >
        {TAB_IDS.map((id) => (
          <Tabs.Trigger
            key={id}
            value={id}
            className="min-h-11 flex-1 rounded-full px-3 text-sm font-medium text-muted transition-colors hover:text-ink data-[state=active]:bg-ink data-[state=active]:text-white"
          >
            {t(`tabs.${id}`)}
          </Tabs.Trigger>
        ))}
      </Tabs.List>
      {TAB_IDS.map((id) => (
        <Tabs.Content key={id} value={id} className="mt-5 rounded-input focus-visible:outline-2">
          {panels[id]}
        </Tabs.Content>
      ))}
    </Tabs.Root>
  );
}
