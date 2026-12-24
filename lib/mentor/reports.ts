import "server-only";
import { db } from "@/lib/db";
import { canRead, type Actor } from "./access";
import { storedMessage } from "./view";

/**
 * Reports (FR-8.6): anyone in a thread can report a message; admins see the original text and
 * close the report. Reporting also flags the message.
 */

export async function reportMessage(
  actor: Actor,
  messageId: string,
  reason: string,
): Promise<boolean> {
  if (actor.role === "ADMIN") return false;
  const message = await db.message.findFirst({
    where: { id: messageId, deletedAt: null },
    select: {
      id: true,
      thread: { select: { studentId: true, assignedMentorId: true, status: true } },
    },
  });
  if (!message || !canRead(actor, message.thread)) return false;
  await db.$transaction([
    db.report.create({
      data: {
        reporterId: actor.id,
        targetType: "MESSAGE",
        targetId: message.id,
        reason: storedMessage(reason).redactedBody,
      },
    }),
    db.message.update({ where: { id: message.id }, data: { flagged: true } }),
  ]);
  return true;
}

export type OpenReport = {
  id: string;
  reason: string;
  createdAt: string;
  reporter: string;
  threadId: string | null;
  /** The reported message as written, contact details included: admins only. */
  original: string | null;
  author: string | null;
};

export async function openReports(admin: Actor): Promise<OpenReport[]> {
  if (admin.role !== "ADMIN") return [];
  const reports = await db.report.findMany({
    where: { status: "OPEN", deletedAt: null },
    orderBy: { createdAt: "asc" },
    take: 100,
    select: {
      id: true,
      reason: true,
      createdAt: true,
      targetType: true,
      targetId: true,
      reporter: { select: { name: true } },
    },
  });
  const ids = reports.filter((r) => r.targetType === "MESSAGE").map((r) => r.targetId);
  const messages = await db.message.findMany({
    where: { id: { in: ids } },
    select: { id: true, body: true, threadId: true, sender: { select: { name: true } } },
  });
  const byId = new Map(messages.map((m) => [m.id, m]));
  return reports.map((r) => {
    const m = byId.get(r.targetId);
    return {
      id: r.id,
      reason: r.reason,
      createdAt: r.createdAt.toISOString(),
      reporter: r.reporter.name,
      threadId: m?.threadId ?? null,
      original: m?.body ?? null,
      author: m?.sender.name ?? null,
    };
  });
}

/** An admin has dealt with a report. Optionally hides the message from everyone. */
export async function closeReport(
  admin: Actor,
  id: string,
  hideMessage: boolean,
): Promise<boolean> {
  if (admin.role !== "ADMIN") return false;
  const report = await db.report.findFirst({
    where: { id, status: "OPEN" },
    select: { targetType: true, targetId: true },
  });
  if (!report) return false;
  await db.$transaction([
    db.report.update({ where: { id }, data: { status: hideMessage ? "ACTIONED" : "DISMISSED" } }),
    ...(hideMessage && report.targetType === "MESSAGE"
      ? [db.message.update({ where: { id: report.targetId }, data: { deletedAt: new Date() } })]
      : []),
  ]);
  return true;
}
