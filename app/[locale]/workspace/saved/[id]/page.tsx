import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Workspace } from "@/components/workspace/workspace";
import { redirect } from "@/i18n/navigation";
import { currentSession } from "@/lib/auth/current";
import { BENCH_SLUG } from "@/lib/bench/parts";
import { SAVED_PREFIX } from "@/lib/saved/limits";
import { getProject } from "@/lib/saved/projects";
import { ProjectIdSchema } from "@/lib/saved/schema";
import { workspaceParts } from "@/lib/workspace/load-parts";

export async function generateMetadata(): Promise<Metadata> {
  // The project's own name stays out of the page title: reading it needs the session.
  const t = await getTranslations("saved");
  return { title: t("metaTitle"), robots: { index: false } };
}

/** A saved project, opened in the lab. Only its owner gets it: anyone else sees "not found". */
async function SavedLoader({
  params,
}: {
  params: PageProps<"/[locale]/workspace/saved/[id]">["params"];
}) {
  const id = ProjectIdSchema.safeParse((await params).id);
  const [locale, session] = await Promise.all([getLocale(), currentSession()]);
  if (!session) return redirect({ href: "/sign-in", locale });
  const saved = id.success ? await getProject(session.userId, id.data) : null;
  if (!saved) notFound();
  const bench = saved.base === BENCH_SLUG;
  return (
    <Workspace
      key={saved.id}
      project={{
        slug: `${SAVED_PREFIX}${saved.id}`,
        title: saved.title,
        code: saved.code,
        netlist: saved.netlist,
        bench,
        saved: { id: saved.id, base: saved.base },
      }}
      parts={workspaceParts(locale, bench)}
    />
  );
}

export default function SavedProjectPage({ params }: PageProps<"/[locale]/workspace/saved/[id]">) {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-ws-bg" aria-busy="true" />}>
      <SavedLoader params={params} />
    </Suspense>
  );
}
