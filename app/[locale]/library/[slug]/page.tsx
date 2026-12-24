import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowLeft, ShieldAlert } from "lucide-react";
import { CopyCodeButton } from "@/components/library/copy-code-button";
import { PartTabs } from "@/components/library/part-tabs";
import { TryItPanel } from "@/components/library/try-it-panel";
import { SiteHeader } from "@/components/layout/site-header";
import { ButtonArrow, buttonClasses } from "@/components/ui/button";
import { Chip, type ChipTone } from "@/components/ui/chip";
import { LocalText } from "@/components/ui/local-text";
import { Link } from "@/i18n/navigation";
import { pick } from "@/lib/i18n/localized";
import { getPart, nextPart, PARTS } from "@/lib/parts";
import type { Part, PinType } from "@/lib/parts/schema";

export function generateStaticParams() {
  return PARTS.map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/library/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const [part, locale] = [getPart(slug), await getLocale()];
  return part ? { title: pick(part.name, locale), description: pick(part.job, locale) } : {};
}

const PIN_TONE: Record<PinType, ChipTone> = {
  power: "warn",
  ground: "neutral",
  digital: "info",
  analog: "success",
  pwm: "info",
  i2c: "info",
  passive: "neutral",
};

async function Overview({ part, locale }: { part: Part; locale: string }) {
  const t = await getTranslations("part");
  return (
    <div className="space-y-5">
      <LocalText as="p" text={part.description} locale={locale} className="text-[17px]" />
      <dl className="grid gap-3 sm:grid-cols-2">
        {part.ratedVoltage && (
          <div className="rounded-input border border-line bg-surface px-4 py-3">
            <dt className="text-[13px] text-muted">{t("voltage")}</dt>
            <dd className="font-mono font-medium" dir="ltr">
              {part.ratedVoltage.min === part.ratedVoltage.max
                ? `${part.ratedVoltage.max} V`
                : `${part.ratedVoltage.min}–${part.ratedVoltage.max} V`}
            </dd>
          </div>
        )}
        {part.typicalCostPkr !== undefined && (
          <div className="rounded-input border border-line bg-surface px-4 py-3">
            <dt className="text-[13px] text-muted">{t("cost")}</dt>
            <dd className="font-medium">{t("costValue", { amount: part.typicalCostPkr })}</dd>
          </div>
        )}
        {part.salvageFrom && (
          <div className="rounded-input border border-line bg-surface px-4 py-3 sm:col-span-2">
            <dt className="text-[13px] text-muted">{t("salvageFrom")}</dt>
            <LocalText as="dd" text={part.salvageFrom} locale={locale} className="font-medium" />
          </div>
        )}
      </dl>
      {part.flagged && (
        <p className="flex items-start gap-2 rounded-input bg-warn-bg px-4 py-3 text-warn-fg">
          <ShieldAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
          {t("adultNote")}
        </p>
      )}
    </div>
  );
}

async function Pinout({ part, locale }: { part: Part; locale: string }) {
  const t = await getTranslations("part");
  return (
    <div className="space-y-4">
      <div className="overflow-hidden rounded-card border border-line bg-surface">
        <table className="w-full text-start text-[15px]">
          <thead className="bg-paper text-[13px] text-muted">
            <tr>
              <th scope="col" className="px-3 py-2 text-start font-medium">
                {t("pin")}
              </th>
              <th scope="col" className="px-3 py-2 text-start font-medium">
                {t("type")}
              </th>
              <th scope="col" className="px-3 py-2 text-start font-medium">
                {t("connect")}
              </th>
            </tr>
          </thead>
          <tbody>
            {part.pins.map((pin) => (
              <tr key={pin.id} className="border-t border-line-soft align-top">
                <th
                  scope="row"
                  className="px-3 py-2.5 text-start font-mono text-[14px] font-medium whitespace-nowrap"
                  dir="ltr"
                >
                  {pin.label}
                </th>
                <td className="px-3 py-2.5">
                  <Chip tone={PIN_TONE[pin.type]}>{t(`pinTypes.${pin.type}`)}</Chip>
                </td>
                <td className="px-3 py-2.5">
                  <LocalText text={pin.description} locale={locale} />
                  {pin.maxCurrentMa !== undefined && (
                    <span className="ms-1 font-mono text-[13px] whitespace-nowrap text-muted">
                      ({t("maxCurrent", { ma: pin.maxCurrentMa })})
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

async function CodeExample({ part }: { part: Part }) {
  const t = await getTranslations("part");
  if (!part.codeExample) {
    return (
      <p className="rounded-input border border-dashed border-border-input bg-surface p-5 text-muted">
        {t("noCode")}
      </p>
    );
  }
  return (
    <div className="overflow-hidden rounded-card bg-ws-panel" dir="ltr">
      <div className="flex items-center justify-between border-b border-ws-line ps-4 pe-1">
        <span className="font-mono text-[13px] text-ws-muted">sketch.ino</span>
        <CopyCodeButton code={part.codeExample} />
      </div>
      <pre className="overflow-x-auto p-4 font-mono text-[13px] leading-relaxed text-ws-text">
        <code>{part.codeExample}</code>
      </pre>
    </div>
  );
}

/** Placeholder shown for a moment during client navigation, while the part's content streams in. */
function PartSkeleton() {
  return (
    <div aria-hidden="true" className="mt-3 animate-pulse">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
        <div className="aspect-[4/3] w-full max-w-[220px] rounded-card bg-line-soft" />
        <div className="w-full max-w-md space-y-3">
          <div className="h-3 w-20 rounded bg-line-soft" />
          <div className="h-10 w-3/4 rounded bg-line-soft" />
          <div className="h-5 w-full rounded bg-line-soft" />
        </div>
      </div>
      <div className="mt-8 h-12 rounded-full bg-line-soft" />
    </div>
  );
}

/**
 * The page frame (header, back link) is the same for every part, so it is shared across
 * links; only this part-specific section reads the URL and sits inside <Suspense>.
 */
export default async function PartPage({ params }: PageProps<"/[locale]/library/[slug]">) {
  const t = await getTranslations("part");
  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto max-w-6xl px-4 pt-6 pb-16 sm:px-6 sm:pt-8">
        <Link
          href="/library"
          className="-ms-2 inline-flex min-h-11 items-center gap-1.5 rounded-input px-2 text-sm font-medium text-muted hover:text-ink"
        >
          <ArrowLeft aria-hidden="true" className="size-4 rtl:-scale-x-100" />
          {t("backToLibrary")}
        </Link>
        <Suspense fallback={<PartSkeleton />}>
          <PartDetails params={params} />
        </Suspense>
      </main>
    </>
  );
}

async function PartDetails({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const part = getPart(slug);
  if (!part) notFound();

  const [t, tl, locale] = await Promise.all([
    getTranslations("part"),
    getTranslations("library"),
    getLocale(),
  ]);
  const next = nextPart(part.slug);

  return (
    <>
      <header className="mt-3 flex flex-col gap-5 sm:flex-row sm:items-center">
        <div className="relative aspect-[4/3] w-full max-w-[220px] shrink-0 overflow-hidden rounded-card border border-line bg-surface">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={part.image}
            alt=""
            width={160}
            height={120}
            className="absolute inset-0 m-auto size-[82%] object-contain"
          />
        </div>
        <div>
          <p className="eyebrow">{tl(`categories.${part.category}`)}</p>
          <h1 className="mt-1 text-[32px] sm:text-[44px]">{pick(part.name, locale)}</h1>
          <p className="mt-2 text-lg text-muted">{pick(part.job, locale)}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Chip tone="info">{tl(`levels.${part.level}`)}</Chip>
            {part.salvageable && <Chip tone="success">{tl("salvageable")}</Chip>}
            {part.flagged && <Chip tone="warn">{tl("needsAdult")}</Chip>}
          </div>
        </div>
      </header>

      <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start">
        <div className="min-w-0">
          <PartTabs
            panels={{
              overview: <Overview part={part} locale={locale} />,
              pinout: <Pinout part={part} locale={locale} />,
              code: <CodeExample part={part} />,
            }}
          />

          {part.beginnerMistakes.length > 0 && (
            <section className="mt-10" aria-labelledby="mistakes-title">
              <h2 id="mistakes-title" className="text-[22px]">
                {t("mistakes")}
              </h2>
              <ol className="mt-4 space-y-3">
                {part.beginnerMistakes.map((m, i) => (
                  <li
                    key={i}
                    className="flex gap-3 rounded-input border border-line bg-surface px-4 py-3"
                  >
                    <span
                      aria-hidden="true"
                      className="flex size-7 shrink-0 items-center justify-center rounded-full bg-warn-bg font-mono text-sm font-medium text-warn-fg"
                    >
                      {i + 1}
                    </span>
                    <LocalText text={m} locale={locale} className="pt-0.5" />
                  </li>
                ))}
              </ol>
            </section>
          )}
        </div>

        <aside className="space-y-6 lg:sticky lg:top-6">
          {part.tryIt && <TryItPanel tryIt={part.tryIt} />}
          <Link href={`/library/${next.slug}`} className={buttonClasses("primary", "w-full")}>
            {t("nextPart")}
            <ButtonArrow />
          </Link>
        </aside>
      </div>
    </>
  );
}
