"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { IdeaForm } from "./idea-form";

/** Home's idea box: opens a new project in the lab, where the AI helper plans it. */
export function HomeIdeaBox() {
  const t = useTranslations("landing");
  const router = useRouter();
  return (
    <IdeaForm
      tone="light"
      label={t("ideaLabel")}
      placeholder={t("ideaPlaceholder")}
      submitLabel={t("ideaStart")}
      examplesLabel={t("ideaExamples")}
      examples={[t("ideaExample1"), t("ideaExample2"), t("ideaExample3")]}
      onSubmit={(idea) => router.push(`/workspace/new?idea=${encodeURIComponent(idea)}`)}
    />
  );
}
