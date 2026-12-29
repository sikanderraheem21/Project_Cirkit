import "server-only";
import { db } from "@/lib/db";
import { NetlistSchema, type Netlist } from "@/lib/netlist/schema";
import { MAX_PROJECTS } from "./limits";
import { knownParts, SavedPlanSchema, type Save } from "./schema";

// Saved projects: a student's own circuits and code, kept with their account.
// Every function takes the owner's id and puts it in the query, so one account can never read or
// change another's project: a wrong id answers "not found", the same as a missing one.
// No versions: a project has one circuit row and one code row, and saving writes over them.

export type SavedSummary = {
  id: string;
  title: string;
  base: string;
  parts: number;
  updatedAt: Date;
};
export type SavedProject = {
  id: string;
  title: string;
  base: string;
  netlist: Netlist;
  code: string;
};

const BLANK = "blank";
const baseOf = (plan: unknown): string => SavedPlanSchema.safeParse(plan).data?.base ?? BLANK;

// A question to a mentor also makes a Project row (status STUCK, no circuit): never one of these.
const mine = (ownerId: string) => ({
  ownerId,
  deletedAt: null,
  status: "ACTIVE" as const,
  circuitVersions: { some: {} },
});

/** The owner's projects, the one changed last first. */
export async function listProjects(ownerId: string): Promise<SavedSummary[]> {
  const rows = await db.project.findMany({
    where: mine(ownerId),
    orderBy: { updatedAt: "desc" },
    take: MAX_PROJECTS,
    select: {
      id: true,
      title: true,
      plan: true,
      updatedAt: true,
      circuitVersions: { select: { netlist: true }, take: 1 },
    },
  });
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    base: baseOf(r.plan),
    parts: NetlistSchema.safeParse(r.circuitVersions[0]?.netlist).data?.components.length ?? 0,
    updatedAt: r.updatedAt,
  }));
}

/** One project, only if it is this owner's. */
export async function getProject(ownerId: string, id: string): Promise<SavedProject | null> {
  const row = await db.project.findFirst({
    where: { id, ...mine(ownerId) },
    select: {
      id: true,
      title: true,
      plan: true,
      circuitVersions: { select: { netlist: true }, take: 1 },
      codeVersions: { select: { source: true }, take: 1 },
    },
  });
  // What the database holds is checked again: an older or damaged row must not reach the lab.
  const netlist = NetlistSchema.safeParse(row?.circuitVersions[0]?.netlist);
  if (!row || !netlist.success || !knownParts(netlist.data)) return null;
  return {
    id: row.id,
    title: row.title,
    base: baseOf(row.plan),
    netlist: netlist.data,
    code: row.codeVersions[0]?.source ?? "",
  };
}

/** Saves a new project. "full" when the account already holds as many as it may. */
export async function createProject(ownerId: string, save: Save): Promise<string | "full"> {
  if ((await db.project.count({ where: mine(ownerId) })) >= MAX_PROJECTS) return "full";
  const row = await db.project.create({
    data: {
      ownerId,
      title: save.title,
      // A saved circuit has no idea text: nothing a student typed about themselves is kept.
      idea: "",
      stage: "WIRE",
      plan: { base: save.base },
      circuitVersions: { create: { netlist: save.netlist, createdBy: "USER" } },
      codeVersions: { create: { source: save.code } },
    },
    select: { id: true },
  });
  return row.id;
}

/** Writes the circuit and code over the saved ones. False when it is not this owner's project. */
export async function updateProject(ownerId: string, id: string, save: Save): Promise<boolean> {
  const found = await db.project.findFirst({
    where: { id, ...mine(ownerId) },
    select: { id: true },
  });
  if (!found) return false;
  await db.project.update({
    where: { id },
    data: {
      // The name is not written here: the lab sends the one it opened with, and that would undo
      // a rename made in My projects meanwhile. The date is set so the list's order follows.
      updatedAt: new Date(),
      circuitVersions: { updateMany: { where: {}, data: { netlist: save.netlist } } },
      codeVersions: { updateMany: { where: {}, data: { source: save.code } } },
    },
  });
  return true;
}

export async function renameProject(ownerId: string, id: string, title: string): Promise<boolean> {
  const done = await db.project.updateMany({ where: { id, ...mine(ownerId) }, data: { title } });
  return done.count === 1;
}

/** Takes a project off the owner's list. The row stays (deletedAt), like every other model. */
export async function deleteProject(ownerId: string, id: string): Promise<boolean> {
  const done = await db.project.updateMany({
    where: { id, ...mine(ownerId) },
    data: { deletedAt: new Date() },
  });
  return done.count === 1;
}
