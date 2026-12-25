"use client";

import { PackageCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { DeliveredReply } from "@/lib/marketplace/feed";

type Props = { id: string; onDelivered: (id: string) => void };

/** Asks once before marking, so a stray tap does not take a part off the Marketplace. */
export function DeliverButton({ id, onDelivered }: Props) {
  const t = useTranslations("marketplace.list");
  const [step, setStep] = useState<"idle" | "confirm" | "sending">("idle");
  const [failed, setFailed] = useState(false);

  async function confirm() {
    setStep("sending");
    setFailed(false);
    try {
      const response = await fetch(`/api/marketplace/${id}/delivered`, { method: "POST" });
      const reply = (await response.json()) as DeliveredReply;
      if (reply.ok) return onDelivered(id);
    } catch {
      // Offline or our side broke: say so below and let them try again.
    }
    setFailed(true);
    setStep("confirm");
  }

  if (step === "idle") {
    return (
      <Button variant="secondary" className="mt-2 w-full" onClick={() => setStep("confirm")}>
        <PackageCheck aria-hidden="true" className="size-4" />
        {t("deliver")}
      </Button>
    );
  }

  return (
    <div className="mt-2 flex flex-col gap-2 rounded-input bg-paper p-3">
      <p className="text-sm font-medium">{t("deliverConfirm")}</p>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => void confirm()} disabled={step === "sending"}>
          {step === "sending" ? t("delivering") : t("deliverYes")}
        </Button>
        <Button variant="secondary" onClick={() => setStep("idle")} disabled={step === "sending"}>
          {t("deliverNo")}
        </Button>
      </div>
      {failed && (
        <p className="text-sm font-medium text-warn-fg" role="alert">
          {t("deliverFailed")}
        </p>
      )}
    </div>
  );
}
