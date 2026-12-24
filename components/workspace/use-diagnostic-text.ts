"use client";

import { useTranslations } from "next-intl";
import { useCallback } from "react";
import { friendlyError } from "@/lib/compile/friendly";
import type { CompileDiagnostic } from "@/lib/compile/schema";

/** Turns a compiler message into the student's language: a friendly explanation when we have one. */
export function useDiagnosticText() {
  const t = useTranslations("workspace.friendly");
  return useCallback(
    (d: CompileDiagnostic): { friendly: string | null; original: string } => {
      const f = friendlyError(d.message);
      return { friendly: f ? t(f.key, f.params) : null, original: d.message };
    },
    [t],
  );
}
