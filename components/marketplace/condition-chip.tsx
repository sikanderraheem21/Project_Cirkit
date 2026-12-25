import { useTranslations } from "next-intl";
import { Chip, type ChipTone } from "@/components/ui/chip";
import type { ListingCondition } from "@/lib/marketplace/conditions";

const TONE: Record<ListingCondition, ChipTone> = {
  works: "success",
  repair: "warn",
  salvage: "info",
};

/** Works (green), Needs repair (orange) or For salvage (blue), the same on cards and in the detail. */
export function ConditionChip({ condition }: { condition: ListingCondition }) {
  const t = useTranslations("marketplace.conditions");
  return <Chip tone={TONE[condition]}>{t(condition)}</Chip>;
}
