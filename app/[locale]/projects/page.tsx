import { Drone, Lightbulb, Sprout, Swords } from "lucide-react";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { MyProjects } from "@/components/projects/my-projects";
import { SiteHeader } from "@/components/layout/site-header";
import { ButtonArrow, buttonClasses } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { getReadyBuild } from "@/lib/arena/ready";
import { BENCH_SLUG } from "@/lib/bench/parts";
import { BENCH_STARTER } from "@/lib/bench/starter";
import { pick } from "@/lib/i18n/localized";
import { PARTS } from "@/lib/parts";
import { getStarterProject } from "@/lib/projects";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("projects");
  return { title: t("metaTitle") };
}

/** In this order: the easiest first. Each opens in the lab with every part and wire in place. */
const READY = [
  // My first circuit: a cell, a switch and a bulb, with no Uno and no code (lib/bench).
  { key: "first", slug: BENCH_SLUG, Icon: Lightbulb },
  { key: "plant", slug: "thirsty-plant-alarm", Icon: Sprout },
  { key: "sumo", slug: "sumo-robot", Icon: Swords },
  { key: "drone", slug: "drone", Icon: Drone },
] as const;

/** How many part pictures a card shows. */
const SHOWN = 5;

/** Ready-made projects: pick one, and the lab opens with it built and ready to try. */
export default async function ProjectsPage() {
  const [t, tBench, locale] = await Promise.all([
    getTranslations("projects"),
    getTranslations("bench"),
    getLocale(),
  ]);
  const cards = READY.flatMap(({ key, slug, Icon }) => {
    const project = getStarterProject(slug);
    const build = getReadyBuild(slug);
    const first = slug === BENCH_SLUG;
    const named = project?.title ?? build?.title;
    const title = first ? tBench("title") : named && pick(named, locale);
    const netlist = first ? BENCH_STARTER : (project?.referenceCircuit ?? build?.netlist);
    if (!title || !netlist) return [];
    // One picture for each kind of part on the bench.
    const kinds = [...new Set(netlist.components.map((c) => c.part))];
    const images = kinds.flatMap((part) => PARTS.find((p) => p.slug === part)?.image ?? []);
    return [{ key, slug, Icon, title, images, count: netlist.components.length }];
  });

  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto max-w-6xl px-4 pt-8 pb-16 sm:px-6 sm:pt-12">
        {/* Signed in: your own saved projects come first. The rest of the page stays prerendered. */}
        <Suspense fallback={null}>
          <MyProjects />
        </Suspense>
        <p className="eyebrow">{t("eyebrow")}</p>
        <h1 className="mt-2 text-[36px] sm:text-[48px]">{t("title")}</h1>
        <p className="mt-3 max-w-2xl text-muted">{t("intro")}</p>
        <ol className="mt-8 grid gap-6 md:grid-cols-2 xl:grid-cols-4">
          {cards.map(({ key, slug, Icon, title, images, count }, i) => (
            <li key={slug} className="flex">
              <Link
                href={`/workspace/${slug}`}
                data-testid={`ready-${key}`}
                className="group flex w-full flex-col items-start gap-3 rounded-card border border-line bg-surface p-5 hover:border-ink sm:p-6"
              >
                <span className="flex w-full items-center justify-between">
                  <span
                    className="grid size-12 place-items-center rounded-full bg-lime font-display text-2xl text-ink"
                    aria-hidden="true"
                    dir="ltr"
                  >
                    {i + 1}
                  </span>
                  <span className="grid size-12 place-items-center rounded-input bg-ink text-lime">
                    <Icon className="size-6" aria-hidden="true" />
                  </span>
                </span>
                <h2 className="text-2xl">{title}</h2>
                <p className="text-muted">{t(`items.${key}.body`)}</p>
                <span className="flex flex-wrap items-center gap-2" aria-hidden="true">
                  {images.slice(0, SHOWN).map((src) => (
                    <span
                      key={src}
                      className="relative size-12 rounded-input border border-line bg-paper"
                    >
                      {/* Plain <img>: static SVGs need no optimiser, and work offline once cached. */}
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={src}
                        alt=""
                        width={48}
                        height={48}
                        loading="lazy"
                        decoding="async"
                        className="absolute inset-0 m-auto size-[80%] object-contain"
                      />
                    </span>
                  ))}
                </span>
                <p className="text-sm text-muted">
                  {t("parts", { count })} · {t(`items.${key}.run`)}
                </p>
                <span className={`${buttonClasses("primary")} mt-auto`}>
                  {t("open")}
                  <ButtonArrow />
                </span>
              </Link>
            </li>
          ))}
        </ol>
      </main>
    </>
  );
}
