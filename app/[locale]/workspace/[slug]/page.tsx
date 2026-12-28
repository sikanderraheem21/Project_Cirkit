import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Workspace } from "@/components/workspace/workspace";
import blankSketch from "@/data/sketches/blank.json";
import { READY_BUILDS, getReadyBuild } from "@/lib/arena/ready";
import { BENCH_ONLY_MODELS, BENCH_PARTS, BENCH_SLUG } from "@/lib/bench/parts";
import { BENCH_STARTER } from "@/lib/bench/starter";
import { pick } from "@/lib/i18n/localized";
import { PARTS } from "@/lib/parts";
import { STARTER_PROJECTS, getStarterProject } from "@/lib/projects";
import { NEW_SLUG } from "@/lib/workspace/slugs";
import type { WorkspacePart, WorkspaceProject } from "@/lib/workspace/types";

/** An empty board and a starter sketch, for building anything. */
const BLANK_SLUG = "blank";

export function generateStaticParams() {
  return [
    ...STARTER_PROJECTS.map((p) => ({ slug: p.slug })),
    ...READY_BUILDS.map((b) => ({ slug: b.slug })),
    { slug: BLANK_SLUG },
    { slug: NEW_SLUG },
    { slug: BENCH_SLUG },
  ];
}

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/workspace/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const [project, locale, t] = [
    getStarterProject(slug),
    await getLocale(),
    await getTranslations("workspace"),
  ];
  if (slug === BLANK_SLUG) return { title: t("metaTitle", { project: t("blankTitle") }) };
  if (slug === NEW_SLUG) return { title: t("metaTitle", { project: t("newTitle") }) };
  if (slug === BENCH_SLUG) {
    const tBench = await getTranslations("bench");
    return { title: t("metaTitle", { project: tBench("title") }) };
  }
  const title = (project ?? getReadyBuild(slug))?.title;
  return title ? { title: t("metaTitle", { project: pick(title, locale) }) } : {};
}

/**
 * Only what the workspace needs, localised here so the browser gets plain strings. The
 * first-circuit bench gets its own few parts; every other lab gets the rest, so a loose cell or
 * bulb is never offered beside the Uno (the pin simulator has no model for them).
 */
function workspaceParts(locale: string, bench: boolean): WorkspacePart[] {
  const benchParts: readonly string[] = BENCH_PARTS;
  return PARTS.filter((p) =>
    bench ? benchParts.includes(p.slug) : !BENCH_ONLY_MODELS.has(p.simModel),
  ).map((p) => ({
    slug: p.slug,
    name: pick(p.name, locale),
    job: pick(p.job, locale),
    category: p.category,
    simModel: p.simModel,
    image: p.image,
    pins: p.pins.map((pin) => ({ id: pin.id, type: pin.type, label: pin.label })),
    defaultProps: p.defaultProps,
    ratedVoltage: p.ratedVoltage,
    flagged: p.flagged,
    ...(p.tryIt?.kind === "analog"
      ? {
          slider: {
            label: pick(p.tryIt.control, locale),
            min: p.tryIt.min,
            max: p.tryIt.max,
            step: p.tryIt.step,
            initial: p.tryIt.initial,
            minLabel: pick(p.tryIt.minLabel, locale),
            maxLabel: pick(p.tryIt.maxLabel, locale),
            ranges: p.tryIt.ranges.map((r) => ({
              max: r.max,
              label: pick(r.label, locale),
              tone: r.tone,
            })),
          },
        }
      : {}),
  }));
}

async function WorkspaceLoader({
  params,
}: {
  params: PageProps<"/[locale]/workspace/[slug]">["params"];
}) {
  const { slug } = await params;
  const locale = await getLocale();
  const empty = { board: "arduino-uno" as const, components: [], wires: [] };

  let data: WorkspaceProject;
  if (slug === BENCH_SLUG) {
    // My first circuit: a cell, a switch and a bulb, ready to try. No Uno and no code.
    const t = await getTranslations("bench");
    data = { slug, title: t("title"), code: "", netlist: BENCH_STARTER, bench: true };
  } else if (slug === BLANK_SLUG || slug === NEW_SLUG) {
    const t = await getTranslations("workspace");
    const title = slug === NEW_SLUG ? t("newTitle") : t("blankTitle");
    data = { slug, title, code: blankSketch.code, netlist: empty };
  } else if (getReadyBuild(slug)) {
    // The sumo robot or the drone, ready-wired: Run takes it to the ring or into the air.
    const build = getReadyBuild(slug)!;
    data = {
      slug: build.slug,
      title: pick(build.title, locale),
      code: build.code,
      netlist: build.netlist,
    };
  } else {
    const project = getStarterProject(slug);
    if (!project) notFound();
    data = {
      slug: project.slug,
      title: pick(project.title, locale),
      // Projects without tested code yet start from the starter sketch, so students can write it.
      code: project.referenceCode ?? blankSketch.code,
      netlist: project.referenceCircuit ?? empty,
    };
  }
  return (
    <Workspace key={data.slug} project={data} parts={workspaceParts(locale, data.bench === true)} />
  );
}

function WorkspaceSkeleton() {
  return <div className="min-h-dvh bg-ws-bg" aria-busy="true" />;
}

export default function WorkspacePage({ params }: PageProps<"/[locale]/workspace/[slug]">) {
  return (
    <Suspense fallback={<WorkspaceSkeleton />}>
      <WorkspaceLoader params={params} />
    </Suspense>
  );
}
