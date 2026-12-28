import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Workspace } from "@/components/workspace/workspace";
import blankSketch from "@/data/sketches/blank.json";
import { READY_BUILDS, getReadyBuild } from "@/lib/arena/ready";
import { BENCH_SLUG } from "@/lib/bench/parts";
import { BENCH_STARTER } from "@/lib/bench/starter";
import { pick } from "@/lib/i18n/localized";
import { STARTER_PROJECTS, getStarterProject } from "@/lib/projects";
import { workspaceParts } from "@/lib/workspace/load-parts";
import { NEW_SLUG } from "@/lib/workspace/slugs";
import type { WorkspaceProject } from "@/lib/workspace/types";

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
