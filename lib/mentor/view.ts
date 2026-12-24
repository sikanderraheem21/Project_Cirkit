// What each person sees of a mentor thread (M7). Pure: the server builds these and sends them;
// nothing here reads the database. Zod-free, so client components can import the types.
import { redactContacts } from "@/lib/moderation/redact";
import {
  canRate,
  canReply,
  canResolve,
  type Actor,
  type ActorRole,
  type ThreadAccess,
  type ThreadStatus,
} from "./access";
import type { AskReason } from "./limits";
import type { ThreadContext } from "./schema";

export type Verdict = "correct" | "needsFix";

/** A thread as stored, with what the view needs. */
export type ThreadRow = ThreadAccess & {
  id: string;
  reason: AskReason;
  title: string;
  createdAt: Date;
  context: ThreadContext;
  messages: {
    id: string;
    senderId: string;
    body: string;
    redactedBody: string;
    createdAt: Date;
    sender: { role: ActorRole | "TEACHER"; name: string };
  }[];
  /** This viewer's check of the AI's answer, if they made one. */
  myRating: Verdict | null;
  /** The question carries something the AI said, so there is an answer to check. */
  hasAiAnswer: boolean;
};

export type MessageView = {
  id: string;
  from: "student" | "mentor";
  /** A mentor's name. Students stay anonymous to mentors; admins see the username. */
  author: string | null;
  /** Contact details hidden, except for admins, who see the original. */
  text: string;
  /** Something was hidden from this message. */
  hidden: boolean;
  mine: boolean;
  at: string;
};

export type ThreadView = {
  id: string;
  status: ThreadStatus;
  reason: AskReason;
  title: string;
  createdAt: string;
  messages: MessageView[];
  /** The project. Mentors and admins only: the student already has it in the lab. */
  context: ThreadContext | null;
  can: { reply: boolean; resolve: boolean; rate: boolean };
  myRating: Verdict | null;
  /** Admins see the original text of every message. */
  original: boolean;
};

export type ThreadSummary = {
  id: string;
  status: ThreadStatus;
  reason: AskReason;
  title: string;
  createdAt: string;
  /** The first message (the question), contact details hidden. */
  question: string;
  mine: boolean;
};

export function threadView(row: ThreadRow, viewer: Actor): ThreadView {
  const admin = viewer.role === "ADMIN";
  return {
    id: row.id,
    status: row.status,
    reason: row.reason,
    title: row.title,
    createdAt: row.createdAt.toISOString(),
    messages: row.messages.map((m) => {
      const fromMentor = m.sender.role === "MENTOR";
      return {
        id: m.id,
        from: fromMentor ? "mentor" : "student",
        author: admin || fromMentor ? m.sender.name : null,
        text: admin ? m.body : m.redactedBody,
        hidden: m.body !== m.redactedBody,
        mine: m.senderId === viewer.id,
        at: m.createdAt.toISOString(),
      };
    }),
    context: viewer.role === "STUDENT" ? null : row.context,
    can: {
      reply: canReply(viewer, row),
      resolve: canResolve(viewer, row),
      rate: row.hasAiAnswer && canRate(viewer, row),
    },
    myRating: row.myRating,
    original: admin,
  };
}

export function threadSummary(
  row: Omit<ThreadRow, "context" | "myRating" | "hasAiAnswer">,
  viewer: Actor,
): ThreadSummary {
  return {
    id: row.id,
    status: row.status,
    reason: row.reason,
    title: row.title,
    createdAt: row.createdAt.toISOString(),
    question: row.messages[0]?.redactedBody ?? "",
    mine: row.studentId === viewer.id || row.assignedMentorId === viewer.id,
  };
}

/** A message as stored: the original (moderators only) and the copy everyone else sees. */
export function storedMessage(text: string): { body: string; redactedBody: string } {
  return { body: text, redactedBody: redactContacts(text).text };
}

/** The project a question carries, with contact details removed from the text a child wrote. */
export function cleanContext(context: ThreadContext): ThreadContext {
  const clean = (text: string) => redactContacts(text).text;
  return { ...context, idea: clean(context.idea), aiLines: context.aiLines.map(clean) };
}

/** The thread's title: the plan's, or the start of the idea. */
export function threadTitle(context: ThreadContext): string {
  return (context.plan?.title ?? context.idea).slice(0, 80) || "Project";
}
