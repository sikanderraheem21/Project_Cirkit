"use client";

import { BadgeCheck, CircleUserRound, Clock, MapPin, ShieldCheck, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";
import { Chip } from "@/components/ui/chip";
import type { FeedListing } from "@/lib/marketplace/feed";
import { AreaMap } from "./area-map";
import { ConditionChip } from "./condition-chip";
import { DeliverButton } from "./deliver-button";

type Props = {
  /** Null when the link points at a part that is no longer listed (delivered, or never existed). */
  listing: FeedListing | null;
  category: string;
  added: string;
  distance?: string;
  onClose: () => void;
  onDelivered: (id: string) => void;
};

/**
 * One part in full, over the list: the browser's own modal dialog (focus stays inside, Esc and
 * the back button close it). Full screen on phones, a centred card on bigger screens.
 */
export function ListingDetail({ listing, category, added, distance, onClose, onDelivered }: Props) {
  const t = useTranslations("marketplace.detail");
  const tl = useTranslations("marketplace.list");
  const ref = useRef<HTMLDialogElement>(null);

  // Mounted only while open, so open it as a modal straight away.
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      // A click on the dimmed backdrop (outside the inner box) closes it.
      onClick={(e) => {
        if (e.target === ref.current) ref.current.close();
      }}
      aria-labelledby="listing-detail-title"
      className="m-0 h-dvh max-h-none w-full max-w-none bg-surface text-ink backdrop:bg-ink/60 sm:m-auto sm:h-auto sm:max-h-[90dvh] sm:max-w-2xl sm:rounded-card"
    >
      <div className="flex min-h-full flex-col">
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-line bg-surface px-4 py-2">
          <p className="eyebrow">{t("eyebrow")}</p>
          <button
            type="button"
            onClick={() => ref.current?.close()}
            aria-label={t("close")}
            className="inline-flex size-11 items-center justify-center rounded-input text-muted hover:text-ink"
          >
            <X aria-hidden="true" className="size-6" />
          </button>
        </div>

        {listing ? (
          <div className="flex flex-col gap-4 p-4 sm:p-6">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={listing.photoUrl}
              alt={listing.name}
              width={1280}
              height={960}
              className="max-h-[50dvh] w-full rounded-card bg-paper object-contain"
            />
            <div className="flex flex-wrap gap-1.5">
              <ConditionChip condition={listing.condition} />
              <Chip>{category}</Chip>
              {listing.mine && (
                <Chip tone="lime" icon={<BadgeCheck aria-hidden="true" className="size-3.5" />}>
                  {tl("yours")}
                </Chip>
              )}
            </div>
            <h2 id="listing-detail-title" dir="auto" className="text-[28px] leading-tight">
              {listing.name}
            </h2>
            <p dir="auto" className="whitespace-pre-line text-muted">
              {listing.description}
            </p>

            <ul className="flex flex-col gap-1.5 text-sm text-muted">
              <li className="inline-flex items-center gap-2">
                <CircleUserRound aria-hidden="true" className="size-4 shrink-0" />
                {tl.rich("sharedBy", { name: listing.owner, bdi: (chunks) => <bdi>{chunks}</bdi> })}
              </li>
              <li className="inline-flex flex-wrap items-center gap-x-2">
                <MapPin aria-hidden="true" className="size-4 shrink-0" />
                <span dir="auto">{listing.area}</span>
                {distance && <span>· {distance}</span>}
              </li>
              <li className="inline-flex items-center gap-2">
                <Clock aria-hidden="true" className="size-4 shrink-0" />
                {added}
              </li>
            </ul>

            <section aria-labelledby="listing-where" className="flex flex-col gap-2">
              <h3 id="listing-where" className="text-lg">
                {t("where")}
              </h3>
              {listing.latitude !== null && listing.longitude !== null ? (
                <AreaMap
                  point={{ latitude: listing.latitude, longitude: listing.longitude }}
                  area={listing.area}
                />
              ) : (
                <p className="rounded-input bg-paper p-3 text-sm text-muted">{t("noMap")}</p>
              )}
            </section>

            <p className="flex items-start gap-2 rounded-input bg-info-bg p-3 text-sm text-info-fg">
              <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              {t("safety")}
            </p>

            {listing.mine && <DeliverButton id={listing.id} onDelivered={onDelivered} />}
          </div>
        ) : (
          <div className="flex flex-col items-start gap-3 p-6">
            <h2 id="listing-detail-title" className="text-2xl">
              {t("goneTitle")}
            </h2>
            <p className="text-muted">{t("goneText")}</p>
          </div>
        )}
      </div>
    </dialog>
  );
}
