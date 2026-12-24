// Who may do what in a mentor thread (M7). Pure and Zod-free, so it is easy to test and the
// server is the only place that decides.

export type ActorRole = "STUDENT" | "MENTOR" | "ADMIN";
/** The signed-in person, read fresh from the database (not only from the cookie). */
export type Actor = { id: string; role: ActorRole; name: string; verified: boolean };

export type ThreadStatus = "OPEN" | "ASSIGNED" | "ANSWERED" | "CLOSED";
export type ThreadAccess = {
  studentId: string;
  assignedMentorId: string | null;
  status: ThreadStatus;
};

/** A mentor may help once an admin has verified them. */
const activeMentor = (a: Actor) => a.role === "MENTOR" && a.verified;
/** A thread no other mentor has taken yet, or one this mentor took. */
const mentorMay = (a: Actor, t: ThreadAccess) =>
  activeMentor(a) && (t.assignedMentorId === null || t.assignedMentorId === a.id);

/** Students see their own questions; verified mentors the open queue and their own; admins all. */
export function canRead(a: Actor, t: ThreadAccess): boolean {
  if (a.role === "ADMIN") return true;
  if (a.role === "STUDENT") return t.studentId === a.id;
  return mentorMay(a, t);
}

/** Admins moderate but do not chat. Nobody writes in a solved thread. */
export function canReply(a: Actor, t: ThreadAccess): boolean {
  if (t.status === "CLOSED") return false;
  if (a.role === "STUDENT") return t.studentId === a.id;
  return mentorMay(a, t);
}

/** The student, or the mentor who answered, can mark it solved. */
export function canResolve(a: Actor, t: ThreadAccess): boolean {
  if (t.status === "CLOSED") return false;
  if (a.role === "STUDENT") return t.studentId === a.id;
  return activeMentor(a) && t.assignedMentorId === a.id;
}

/** Any verified mentor who can read it may check the AI's answer. */
export function canRate(a: Actor, t: ThreadAccess): boolean {
  return mentorMay(a, t);
}

/** After a message: a mentor's reply takes the thread and answers it; a student's waits for one. */
export function afterMessage(
  a: Actor,
  t: ThreadAccess,
): Pick<ThreadAccess, "status" | "assignedMentorId"> {
  if (a.role === "MENTOR") return { status: "ANSWERED", assignedMentorId: a.id };
  return {
    status: t.assignedMentorId ? "ASSIGNED" : "OPEN",
    assignedMentorId: t.assignedMentorId,
  };
}
