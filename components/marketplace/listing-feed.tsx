"use client";

import { ArrowUp, PackageOpen, SearchX } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { EXAMPLE_LISTINGS } from "@/lib/marketplace/example-listings";
import {
  mergeFeed,
  showWaiting,
  type FeedListing,
  type FeedReply,
  type FeedState,
} from "@/lib/marketplace/feed";
import {
  NO_FILTER,
  distanceTo,
  filterFeed,
  isFiltered,
  needsLocation,
  type FeedFilter,
} from "@/lib/marketplace/filter";
import { DeliverButton } from "./deliver-button";
import { FeedFilters } from "./feed-filters";
import { ListingCard } from "./listing-card";
import { ListingDetail } from "./listing-detail";
import { useHere } from "./use-here";

/** How often an open Marketplace checks for new and delivered parts (only while it is on screen). */
const POLL_MS = 10_000;

type Props = { initial: FeedListing[]; initialNow: string };

/**
 * The live list: new parts from anyone appear without a reload, delivered ones disappear. Search
 * and filters run here in the browser, so they are instant and keep up with the live updates.
 */
export function ListingFeed({ initial, initialNow }: Props) {
  const t = useTranslations("marketplace.list");
  const tc = useTranslations("marketplace.categories");
  const format = useFormatter();
  const [feed, setFeed] = useState<FeedState>({ shown: initial, waiting: [] });
  // The server's clock for the first paint (so it matches), then the phone's after each check.
  const [now, setNow] = useState(() => new Date(initialNow));
  const [delivered, setDelivered] = useState(false);
  const [filter, setFilter] = useState<FeedFilter>(NO_FILTER);
  const { here, state: hereState, locate } = useHere();
  // The open part lives in the address (?part=…): the back button closes it and the link can be shared.
  const openId = useSearchParams().get("part");
  const pushed = useRef(false);

  useEffect(() => {
    let live = true;
    const check = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        // A plain fetch revalidates with the ETag, so an unchanged feed is an empty 304.
        const response = await fetch("/api/marketplace");
        if (!response.ok) return;
        const reply = (await response.json()) as FeedReply;
        if (!live || !reply.ok) return;
        setFeed((prev) => mergeFeed(prev.shown, reply.listings));
        setNow(new Date());
      } catch {
        // Offline for a moment: the next check tries again.
      }
    };
    const timer = setInterval(() => void check(), POLL_MS);
    document.addEventListener("visibilitychange", check);
    return () => {
      live = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);

  /** Distance and "nearest" ask for the location; if that fails they switch themselves off. */
  function changeFilter(next: FeedFilter) {
    setFilter(next);
    if (needsLocation(next)) {
      locate(() =>
        setFilter((f) => ({
          ...f,
          withinKm: null,
          sort: f.sort === "nearest" ? "newest" : f.sort,
        })),
      );
    }
  }

  function onDelivered(id: string) {
    setFeed((prev) => ({ ...prev, shown: prev.shown.filter((l) => l.id !== id) }));
    setDelivered(true);
  }

  // Next.js keeps useSearchParams in step with pushState, so no router call is needed.
  function openPart(id: string) {
    window.history.pushState(null, "", `?part=${encodeURIComponent(id)}`);
    pushed.current = true;
  }

  function closePart() {
    if (!new URLSearchParams(window.location.search).has("part")) return; // already closed (back button)
    if (pushed.current) {
      pushed.current = false;
      window.history.back();
    } else {
      // Opened from a shared link: drop ?part without leaving the Marketplace.
      window.history.replaceState(null, "", window.location.pathname);
    }
  }

  useEffect(() => {
    const onPop = () => {
      pushed.current = false;
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const { shown, waiting } = feed;
  const visible = useMemo(() => filterFeed(shown, filter, here, now), [shown, filter, here, now]);
  // Only new parts that match the filters are worth a button.
  const waitingMatches = useMemo(
    () => filterFeed(waiting, filter, here, now).length,
    [waiting, filter, here, now],
  );
  const filtered = isFiltered(filter);

  const distanceLabel = (listing: FeedListing) => {
    const km = distanceTo(listing, here);
    if (km === null) return undefined;
    return km < 1 ? t("nearby") : t("kmAway", { km: Math.round(km) });
  };

  const added = (listing: FeedListing) =>
    t("added", { time: format.relativeTime(new Date(listing.createdAt), now) });

  const openListing = openId
    ? (shown.find((l) => l.id === openId) ?? waiting.find((l) => l.id === openId) ?? null)
    : null;
  const detail = openId && (
    <ListingDetail
      key={openId}
      listing={openListing}
      category={openListing ? tc(openListing.category) : ""}
      added={openListing ? added(openListing) : ""}
      distance={openListing ? distanceLabel(openListing) : undefined}
      onClose={closePart}
      onDelivered={(id) => {
        onDelivered(id);
        closePart();
      }}
    />
  );

  if (shown.length === 0 && waiting.length === 0) {
    return (
      <>
        <LiveNote />
        {delivered && <DeliveredNote />}
        <Examples />
        {detail}
      </>
    );
  }

  return (
    <>
      <FeedFilters
        filter={filter}
        onChange={changeFilter}
        hereState={hereState}
        hasHere={here !== null}
      />

      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted">
        <p aria-live="polite">
          {filtered
            ? t("countFiltered", { shown: visible.length, total: shown.length })
            : t("count", { count: shown.length })}
        </p>
        <LiveNote inline />
        {filtered && (
          <button
            type="button"
            onClick={() => setFilter(NO_FILTER)}
            className="min-h-11 font-semibold text-ink underline"
          >
            {t("clearFilters")}
          </button>
        )}
      </div>

      <div aria-live="polite">
        {delivered && <DeliveredNote />}
        {waitingMatches > 0 && (
          <button
            type="button"
            onClick={() => setFeed(showWaiting)}
            className="mb-4 inline-flex min-h-11 items-center gap-2 rounded-full bg-lime px-5 text-[15px] font-semibold text-ink hover:bg-lime/85"
          >
            <ArrowUp aria-hidden="true" className="size-4" />
            {t("newParts", { count: waitingMatches })}
          </button>
        )}
      </div>

      {visible.length === 0 ? (
        <div className="rounded-card border border-dashed border-border-input bg-surface p-8 text-center">
          <SearchX aria-hidden="true" className="mx-auto size-8 text-muted" />
          <p className="mt-2 text-muted">{t("noMatches")}</p>
          <button
            type="button"
            onClick={() => setFilter(NO_FILTER)}
            className="mt-3 min-h-11 rounded-button border border-ink px-4 text-sm font-semibold"
          >
            {t("clearFilters")}
          </button>
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((listing) => (
            <li key={listing.id}>
              <ListingCard
                listing={listing}
                owner={listing.owner}
                mine={listing.mine}
                category={tc(listing.category)}
                condition={listing.condition}
                distance={distanceLabel(listing)}
                added={added(listing)}
                onOpen={() => openPart(listing.id)}
              >
                {listing.mine && <DeliverButton id={listing.id} onDelivered={onDelivered} />}
              </ListingCard>
            </li>
          ))}
        </ul>
      )}
      {detail}
    </>
  );
}

/** "Updates live", with a dot that pulses (unless the student turned motion off). */
function LiveNote({ inline = false }: { inline?: boolean }) {
  const t = useTranslations("marketplace.list");
  return (
    <p className={`items-center gap-2 text-sm text-muted ${inline ? "inline-flex" : "mb-4 flex"}`}>
      <span
        aria-hidden="true"
        className="size-2 rounded-full bg-success-fg motion-safe:animate-pulse"
      />
      {t("live")}
    </p>
  );
}

function DeliveredNote() {
  const t = useTranslations("marketplace.list");
  return (
    <p className="mb-4 rounded-input bg-success-bg px-3 py-2 text-sm text-success-fg" role="status">
      {t("delivered")}
    </p>
  );
}

/** Nothing shared yet: say so, and show three made-up examples, each marked as one. */
function Examples() {
  const t = useTranslations("marketplace.list");
  return (
    <>
      <div className="mb-6 flex flex-col items-start gap-2 rounded-card border border-dashed border-border-input p-6">
        <PackageOpen aria-hidden="true" className="size-8 text-muted" />
        <p className="font-semibold">{t("empty")}</p>
        <p className="text-sm text-muted">{t("emptyHint")}</p>
        <p className="text-sm text-muted">{t("examplesIntro")}</p>
      </div>
      <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {EXAMPLE_LISTINGS.map(({ key, photoUrl }) => (
          <li key={key}>
            <ListingCard
              listing={{
                name: t(`examples.${key}.name`),
                description: t(`examples.${key}.description`),
                area: t(`examples.${key}.area`),
                photoUrl,
              }}
              added={t("example")}
            />
          </li>
        ))}
      </ul>
    </>
  );
}
