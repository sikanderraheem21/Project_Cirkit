import { Battery, MonitorPlay, PlaneTakeoff, Swords } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { SiteHeader } from "@/components/layout/site-header";
import { ButtonArrow, buttonClasses } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Link } from "@/i18n/navigation";
import { MACHINES } from "@/lib/arena/machines";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("arena");
  return { title: t("metaTitle") };
}

const ICONS = { sumo: Swords, drone: PlaneTakeoff } as const;
const TAG_ICONS = { sumo: Battery, drone: MonitorPlay } as const;

/** The way in: two machines to program, a sumo robot and a drone. */
export default async function ArenaPage() {
  const t = await getTranslations("arena");
  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto max-w-6xl px-4 pt-8 pb-16 sm:px-6 sm:pt-12">
        <p className="eyebrow">{t("eyebrow")}</p>
        <h1 className="mt-2 text-[36px] sm:text-[48px]">{t("title")}</h1>
        <p className="mt-3 max-w-2xl text-muted">{t("intro")}</p>
        <ul className="mt-8 grid gap-6 md:grid-cols-2">
          {MACHINES.map((machine) => {
            const Icon = ICONS[machine];
            const TagIcon = TAG_ICONS[machine];
            return (
              <li
                key={machine}
                className="flex flex-col items-start gap-3 rounded-card border border-line bg-surface p-5 sm:p-6"
              >
                <span className="grid size-12 place-items-center rounded-input bg-ink text-lime">
                  <Icon className="size-6" aria-hidden="true" />
                </span>
                <h2 className="text-2xl">{t(`cards.${machine}.title`)}</h2>
                <p className="text-muted">{t(`cards.${machine}.body`)}</p>
                <Chip tone="info" wrap icon={<TagIcon className="size-4" aria-hidden="true" />}>
                  {t(`cards.${machine}.tag`)}
                </Chip>
                <div className="mt-auto flex flex-wrap gap-3">
                  {/* The lab builds it from parts first: the AI places and wires each one, then
                      the machine is tested here through that wiring. */}
                  <Link
                    href={`/workspace/new?idea=${encodeURIComponent(t(`cards.${machine}.buildIdea`))}`}
                    className={buttonClasses("primary")}
                  >
                    {t(`cards.${machine}.build`)}
                    <ButtonArrow />
                  </Link>
                  <Link href={`/arena/${machine}`} className={buttonClasses("secondary")}>
                    {t(`cards.${machine}.cta`)}
                    <ButtonArrow variant="secondary" />
                  </Link>
                </div>
              </li>
            );
          })}
        </ul>
      </main>
    </>
  );
}
