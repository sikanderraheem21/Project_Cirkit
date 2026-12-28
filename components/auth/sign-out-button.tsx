"use client";

import { LogOut } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { useRouter } from "@/i18n/navigation";
import { clearDeviceWork } from "@/lib/workspace/device";

export function SignOutButton() {
  const t = useTranslations("auth.header");
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function signOut() {
    setBusy(true);
    try {
      await fetch("/api/auth/sign-out", { method: "POST" });
    } finally {
      // A shared phone: the next person must not find this person's circuits on it.
      clearDeviceWork();
      router.push("/");
      router.refresh();
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      onClick={signOut}
      disabled={busy}
      className="inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-input px-2 text-sm font-medium text-muted hover:text-ink disabled:opacity-50 sm:px-3"
    >
      <LogOut size={20} aria-hidden="true" className="rtl:-scale-x-100" />
      <span className="sr-only sm:not-sr-only">{t("signOut")}</span>
    </button>
  );
}
