import { BadgeCheck, Recycle, ShieldAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import { Chip } from "@/components/ui/chip";
import { Link } from "@/i18n/navigation";
import type { PartCardData } from "@/lib/parts/search";

export function PartCard({ part, inProject }: { part: PartCardData; inProject: boolean }) {
  const t = useTranslations("library");

  return (
    <Link
      href={`/library/${part.slug}`}
      className={`group flex h-full flex-col rounded-card border bg-surface p-3 transition-colors hover:border-ink sm:p-4 ${
        inProject ? "border-ink" : "border-line"
      }`}
    >
      <div className="relative aspect-[4/3] overflow-hidden rounded-[10px] bg-paper">
        {/* Plain <img>: static SVGs need no optimiser, and work offline once cached. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={part.image}
          alt=""
          width={160}
          height={120}
          loading="lazy"
          decoding="async"
          className="absolute inset-0 m-auto size-[82%] object-contain"
        />
      </div>

      <h3 className="mt-3 text-[15px] leading-snug sm:text-[17px]">{part.name}</h3>
      <p className="mt-1 line-clamp-2 text-[13px] text-muted sm:text-sm">{part.job}</p>

      {(inProject || part.salvageable || part.flagged) && (
        <div className="mt-auto flex flex-wrap gap-1.5 pt-3">
          {inProject && (
            <Chip wrap tone="lime" icon={<BadgeCheck aria-hidden="true" className="size-3.5" />}>
              {t("inYourProject")}
            </Chip>
          )}
          {part.flagged && (
            <Chip wrap tone="warn" icon={<ShieldAlert aria-hidden="true" className="size-3.5" />}>
              {t("needsAdult")}
            </Chip>
          )}
          {part.salvageable && !inProject && (
            <Chip wrap tone="success" icon={<Recycle aria-hidden="true" className="size-3.5" />}>
              {t("salvageable")}
            </Chip>
          )}
        </div>
      )}
    </Link>
  );
}
