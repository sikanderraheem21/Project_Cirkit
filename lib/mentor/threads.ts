import "server-only";
import { db } from "@/lib/db";
import type { Session } from "@/lib/auth/session";
import { afterMessage, canRate, canRead, canReply, canResolve, type Actor } from "./access";
import { ASK_REASONS, MENTOR_LIMITS, type AskReason } from "./limits";
import { ThreadContextSchema, type Ask } from "./schema";
import {
  cleanContext,
  storedMessage,
  threadSummary,
  threadTitle,
  threadView,
  type ThreadRow,
  type ThreadSummary,
  type ThreadView,
  type Verdict,
} from "./view";

/**
 * Mentor threads (M7): a student's question is an Escalation with its first Message; the project
 * it is about is saved as a Project with the circuit and code in `context`. Every message is stored
 * twice: the original (admins only) and a copy with contact details removed (everyone else).
 */

const CATEGORY = {
  requested: "REQUESTED",
  failedFixes: "FAILED_FIXES",
  safety: "SAFETY",
} as const satisfies Record<AskReason, string>;

const asReason = (r: string): AskReason =>
  (ASK_REASONS as readonly string[]).includes(r) ? (r as AskReason) : "requested";

/** The signed-in person, checked against the database (a cookie may outlive a deleted account). */
export async function actorFor(session: Session | null): Promise<Actor | null> {
  if (!session) return null;
  const user = await db.user.findFirst({
    where: { id: session.userId, role: session.role, deletedAt: null },
    select: { id: true, role: true, name: true, mentorProfile: { select: { verification: true } } },
  });
  if (!user || user.role === "TEACHER") return null;
  return {
    id: user.id,
    role: user.role,
    name: user.name,
    verified: user.mentorProfile?.verification === "VERIFIED",
  };
}

/** A student asks a mentor. Returns the new thread's id. */
export async function askMentor(student: Actor, ask: Ask): Promise<string> {
  if (student.role !== "STUDENT") throw new Error("Only students ask mentors.");
  const context = cleanContext(ask.project);
  const title = threadTitle(context);
  return db.$transaction(async (tx) => {
    const project = await tx.project.create({
      data: {
        ownerId: student.id,
        title,
        idea: context.idea,
        starterProjectId: null,
        plan: context.plan ?? undefined,
        status: "STUCK",
      },
    });
    // What the AI said, as one step a mentor can mark correct or in need of a fix (FR-5.5).
    if (context.aiLines.length > 0) {
      await tx.agentRun.create({
        data: {
          projectId: project.id,
          status: context.testsPassed ? "COMPLETED" : "FAILED",
          steps: {
            create: {
              agent: ask.reason === "requested" ? "TUTOR" : "TEST",
              action: "answer",
              summary: context.aiLines.at(-1)!,
              output: { lines: context.aiLines },
              status: context.testsPassed ? "PASSED" : "FAILED",
            },
          },
        },
      });
    }
    const thread = await tx.escalation.create({
      data: {
        projectId: project.id,
        studentId: student.id,
        reason: ask.reason,
        category: CATEGORY[ask.reason],
        context,
        messages: { create: { senderId: student.id, ...storedMessage(ask.question) } },
      },
    });
    return thread.id;
  });
}

const THREAD_SELECT = {
  id: true,
  studentId: true,
  assignedMentorId: true,
  status: true,
  reason: true,
  context: true,
  createdAt: true,
  project: { select: { title: true, agentRuns: { select: { steps: { select: { id: true } } } } } },
  messages: {
    where: { deletedAt: null },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      senderId: true,
      body: true,
      redactedBody: true,
      createdAt: true,
      sender: { select: { role: true, name: true } },
    },
  },
} as const;

async function loadThread(id: string) {
  return db.escalation.findFirst({ where: { id, deletedAt: null }, select: THREAD_SELECT });
}
type Loaded = NonNullable<Awaited<ReturnType<typeof loadThread>>>;

const aiStepId = (t: Loaded) => t.project.agentRuns[0]?.steps[0]?.id ?? null;

async function toRow(t: Loaded, viewer: Actor): Promise<ThreadRow | null> {
  const context = ThreadContextSchema.safeParse(t.context);
  if (!context.success) return null;
  const stepId = aiStepId(t);
  const rating =
    stepId && viewer.role === "MENTOR"
      ? await db.aiAnswerRating.findFirst({
          where: { stepId, mentorId: viewer.id, deletedAt: null },
          select: { verdict: true },
        })
      : null;
  return {
    ...t,
    reason: asReason(t.reason),
    title: t.project.title,
    context: context.data,
    myRating: rating ? (rating.verdict === "CORRECT" ? "correct" : "needsFix") : null,
    hasAiAnswer: stepId !== null,
  };
}

/** One thread as this person may see it, or null. */
export async function getThread(viewer: Actor, id: string): Promise<ThreadView | null> {
  const t = await loadThread(id);
  if (!t || !canRead(viewer, t)) return null;
  const row = await toRow(t, viewer);
  return row && threadView(row, viewer);
}

const SUMMARY_SELECT = {
  id: true,
  studentId: true,
  assignedMentorId: true,
  status: true,
  reason: true,
  createdAt: true,
  project: { select: { title: true } },
  messages: {
    where: { deletedAt: null },
    orderBy: { createdAt: "asc" },
    take: 1,
    select: {
      id: true,
      senderId: true,
      body: true,
      redactedBody: true,
      createdAt: true,
      sender: { select: { role: true, name: true } },
    },
  },
} as const;

/** A student's own questions, newest first. */
export async function studentThreads(student: Actor): Promise<ThreadSummary[]> {
  const rows = await db.escalation.findMany({
    where: { studentId: student.id, deletedAt: null },
    orderBy: { createdAt: "desc" },
    take: 20,
    select: SUMMARY_SELECT,
  });
  return rows.map((r) =>
    threadSummary({ ...r, reason: asReason(r.reason), title: r.project.title }, student),
  );
}

/** A verified mentor's queue: questions nobody has taken, then the ones they are helping with. */
export async function mentorQueue(mentor: Actor): Promise<{
  open: ThreadSummary[];
  mine: ThreadSummary[];
  stats: { helped: number; solved: number };
}> {
  if (mentor.role !== "MENTOR" || !mentor.verified)
    return { open: [], mine: [], stats: { helped: 0, solved: 0 } };
  const [open, mine, helped, solved] = await Promise.all([
    db.escalation.findMany({
      where: { assignedMentorId: null, status: { not: "CLOSED" }, deletedAt: null },
      orderBy: { createdAt: "asc" },
      take: 50,
      select: SUMMARY_SELECT,
    }),
    db.escalation.findMany({
      where: { assignedMentorId: mentor.id, deletedAt: null },
      orderBy: { updatedAt: "desc" },
      take: 50,
      select: SUMMARY_SELECT,
    }),
    db.escalation.count({ where: { assignedMentorId: mentor.id, deletedAt: null } }),
    db.escalation.count({
      where: { assignedMentorId: mentor.id, status: "CLOSED", deletedAt: null },
    }),
  ]);
  const summary = (r: (typeof open)[number]) =>
    threadSummary({ ...r, reason: asReason(r.reason), title: r.project.title }, mentor);
  return { open: open.map(summary), mine: mine.map(summary), stats: { helped, solved } };
}

export type ThreadResult = { ok: true } | { ok: false; reason: "notFound" | "notAllowed" };

/** A reply from the student or a mentor. A mentor's first reply takes the thread. */
export async function postMessage(actor: Actor, id: string, text: string): Promise<ThreadResult> {
  const t = await loadThread(id);
  if (!t || !canRead(actor, t)) return { ok: false, reason: "notFound" };
  if (!canReply(actor, t)) return { ok: false, reason: "notAllowed" };
  const next = afterMessage(actor, t);
  // Only take an untaken thread (two mentors replying at once: the first one wins).
  const taken = await db.escalation.updateMany({
    where: {
      id,
      status: { not: "CLOSED" },
      ...(actor.role === "MENTOR"
        ? { OR: [{ assignedMentorId: null }, { assignedMentorId: actor.id }] }
        : {}),
    },
    data: next,
  });
  if (taken.count === 0) return { ok: false, reason: "notAllowed" };
  await db.message.create({
    data: {
      threadId: id,
      senderId: actor.id,
      ...storedMessage(text.slice(0, MENTOR_LIMITS.messageMax)),
    },
  });
  return { ok: true };
}

export async function resolveThread(actor: Actor, id: string): Promise<ThreadResult> {
  const t = await loadThread(id);
  if (!t || !canRead(actor, t)) return { ok: false, reason: "notFound" };
  if (!canResolve(actor, t)) return { ok: false, reason: "notAllowed" };
  await db.escalation.update({ where: { id }, data: { status: "CLOSED" } });
  return { ok: true };
}

/** A mentor checks the AI's answer (FR-5.5). One check per mentor; checking again changes it. */
export async function rateAiAnswer(
  mentor: Actor,
  id: string,
  verdict: Verdict,
  note: string | undefined,
): Promise<ThreadResult> {
  const t = await loadThread(id);
  if (!t || !canRead(mentor, t)) return { ok: false, reason: "notFound" };
  const stepId = aiStepId(t);
  if (!stepId || !canRate(mentor, t)) return { ok: false, reason: "notAllowed" };
  const data = {
    verdict: verdict === "correct" ? ("CORRECT" as const) : ("NEEDS_FIX" as const),
    note: note ? storedMessage(note).redactedBody : null,
  };
  const existing = await db.aiAnswerRating.findFirst({
    where: { stepId, mentorId: mentor.id, deletedAt: null },
    select: { id: true },
  });
  if (existing) await db.aiAnswerRating.update({ where: { id: existing.id }, data });
  else await db.aiAnswerRating.create({ data: { stepId, mentorId: mentor.id, ...data } });
  return { ok: true };
}
