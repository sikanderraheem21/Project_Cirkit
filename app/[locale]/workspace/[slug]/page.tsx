import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Workspace } from "@/components/workspace/workspace";
import { pick } from "@/lib/i18n/localized";
import { PARTS } from "@/lib/parts";
import { STARTER_PROJECTS, getStarterProject } from "@/lib/projects";
import type { WorkspacePart, WorkspaceProject } from "@/lib/workspace/types";

export function generateStaticParams() {
  return STARTER_PROJECTS.map((p) => ({ slug: p.slug }));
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
  return project ? { title: t("metaTitle", { project: pick(project.title, locale) }) } : {};
}

/** Only what the workspace needs, localised here so the browser gets plain strings. */
function workspaceParts(locale: string): WorkspacePart[] {
  return PARTS.map((p) => ({
    slug: p.slug,
    name: pick(p.name, locale),
    category: p.category,
    simModel: p.simModel,
    image: p.image,
    pins: p.pins.map((pin) => ({ id: pin.id, type: pin.type, label: pin.label })),
    defaultProps: p.defaultProps,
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
  const project = getStarterProject(slug);
  if (!project) notFound();
  const locale = await getLocale();

  const data: WorkspaceProject = {
    slug: project.slug,
    title: pick(project.title, locale),
    code: project.referenceCode ?? "",
    netlist: project.referenceCircuit ?? { board: "arduino-uno", components: [], wires: [] },
  };
  return <Workspace project={data} parts={workspaceParts(locale)} />;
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
