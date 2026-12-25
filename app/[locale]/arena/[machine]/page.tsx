import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Arena, type ArenaKit } from "@/components/arena/arena";
import { isMachine, MACHINES, type Machine } from "@/lib/arena/machines";
import { DRONE_STEPS, SUMO_RIVALS, SUMO_STEPS } from "@/lib/arena/programs";

const KITS: Record<Machine, ArenaKit> = {
  sumo: { machine: "sumo", steps: SUMO_STEPS, rivals: SUMO_RIVALS },
  drone: { machine: "drone", steps: DRONE_STEPS },
};

export function generateStaticParams() {
  return MACHINES.map((machine) => ({ machine }));
}

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/arena/[machine]">): Promise<Metadata> {
  const { machine } = await params;
  if (!isMachine(machine)) return {};
  const t = await getTranslations("arena");
  return { title: `${t(`machines.${machine}`)} · ${t("metaTitle")}` };
}

async function ArenaLoader({
  params,
}: {
  params: PageProps<"/[locale]/arena/[machine]">["params"];
}) {
  const { machine } = await params;
  if (!isMachine(machine)) notFound();
  return <Arena key={machine} kit={KITS[machine]} />;
}

// The frame shows at once; the machine is read from the address inside <Suspense> (instant
// navigation: never await params at the top of a page).
export default function ArenaMachinePage({ params }: PageProps<"/[locale]/arena/[machine]">) {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-ws-bg" aria-busy="true" />}>
      <ArenaLoader params={params} />
    </Suspense>
  );
}
