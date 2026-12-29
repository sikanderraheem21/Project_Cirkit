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
        // A mentor's name is one they typed: a phone number in it must not reach a student.
        author: admin ? m.sender.name : fromMentor ? redactContacts(m.sender.name).text : null,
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

/** The longest each text may be: the same numbers as ThreadContextSchema, PlanSchema and the netlist's. */
const ROOM = { idea: 300, title: 80, text: 400, job: 160, prop: 100, code: 16 * 1024 } as const;

/**
 * The project a question carries, with contact details removed from every piece of text a child
 * could have typed: the idea, the plan's words, the code (a phone number in a comment), the
 * settings on a part, and the AI's lines. A contact swapped for "[contact hidden]" can make a
 * text longer, so each is kept within the room its schema gives it (ROOM): it still fits when read.
 */
export function cleanContext(context: ThreadContext): ThreadContext {
  const clean = (text: string, max: number) => redactContacts(text).text.slice(0, max);
  // In code only comments and quoted text are cleaned: that is where words are typed. A number in
  // the program itself (1000000, 0.48828125) looks like a phone number to the redactor and must
  // not be touched, or the mentor would be shown a sketch that is not the student's.
  const cleanCode = (code: string) =>
    code
      .replace(
        /\/\/[^\n]*|\/\*[\s\S]*?\*\/|"(?:[^"\\\n]|\\.)*"/g,
        (words) => redactContacts(words).text,
      )
      .slice(0, ROOM.code);
  const plan = context.plan && {
    ...context.plan,
    title: clean(context.plan.title, ROOM.title),
    sense: clean(context.plan.sense, ROOM.text),
    decide: clean(context.plan.decide, ROOM.text),
    alert: clean(context.plan.alert, ROOM.text),
    parts: context.plan.parts.map((p) => ({ ...p, job: clean(p.job, ROOM.job) })),
  };
  const netlist = {
    ...context.netlist,
    components: context.netlist.components.map((c) => ({
      ...c,
      props: Object.fromEntries(
        Object.entries(c.props).map(([k, v]) => [
          k,
          typeof v === "string" ? clean(v, ROOM.prop) : v,
        ]),
      ),
    })),
  };
  return {
    ...context,
    idea: clean(context.idea, ROOM.idea),
    plan,
    netlist,
    code: cleanCode(context.code),
    aiLines: context.aiLines.map((line) => clean(line, ROOM.text)),
  };
}

/** The thread's title: the plan's, or the start of the idea. */
export function threadTitle(context: ThreadContext): string {
  return (context.plan?.title ?? context.idea).slice(0, 80) || "Project";
}
