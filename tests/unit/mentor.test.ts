import { describe, expect, it } from "vitest";
import {
  afterMessage,
  canRate,
  canRead,
  canReply,
  canResolve,
  type Actor,
  type ThreadAccess,
} from "@/lib/mentor/access";
import { AskSchema, DecideSchema, ReportSchema } from "@/lib/mentor/schema";
import {
  cleanContext,
  storedMessage,
  threadSummary,
  threadTitle,
  threadView,
  type ThreadRow,
} from "@/lib/mentor/view";
import { getStarterProject } from "@/lib/projects";

const student: Actor = { id: "s1", role: "STUDENT", name: "sara_k", verified: false };
const other: Actor = { id: "s2", role: "STUDENT", name: "ali_b", verified: false };
const mentor: Actor = { id: "m1", role: "MENTOR", name: "Ayesha", verified: true };
const mentor2: Actor = { id: "m2", role: "MENTOR", name: "Bilal", verified: true };
const pending: Actor = { id: "m3", role: "MENTOR", name: "New", verified: false };
const admin: Actor = { id: "a1", role: "ADMIN", name: "Admin", verified: false };

const open: ThreadAccess = { studentId: "s1", assignedMentorId: null, status: "OPEN" };
const taken: ThreadAccess = { studentId: "s1", assignedMentorId: "m1", status: "ANSWERED" };
const closed: ThreadAccess = { ...taken, status: "CLOSED" };

describe("who may do what", () => {
  it("students see only their own questions", () => {
    expect(canRead(student, open)).toBe(true);
    expect(canRead(other, open)).toBe(false);
  });

  it("only verified mentors see the queue, and only until another mentor takes a thread", () => {
    expect(canRead(pending, open)).toBe(false);
    expect(canRead(mentor, open)).toBe(true);
    expect(canRead(mentor2, open)).toBe(true);
    expect(canRead(mentor, taken)).toBe(true);
    expect(canRead(mentor2, taken)).toBe(false);
  });

  it("admins read everything but do not chat", () => {
    expect(canRead(admin, taken)).toBe(true);
    expect(canReply(admin, taken)).toBe(false);
    expect(canResolve(admin, taken)).toBe(false);
    expect(canRate(admin, taken)).toBe(false);
  });

  it("nobody writes in a solved thread", () => {
    for (const a of [student, mentor, admin]) {
      expect(canReply(a, closed)).toBe(false);
      expect(canResolve(a, closed)).toBe(false);
    }
  });

  it("the student or the mentor who answered can mark it solved", () => {
    expect(canResolve(student, taken)).toBe(true);
    expect(canResolve(mentor, taken)).toBe(true);
    expect(canResolve(mentor, open)).toBe(false);
    expect(canResolve(other, taken)).toBe(false);
  });

  it("a pending mentor cannot check the AI's answer", () => {
    expect(canRate(mentor, open)).toBe(true);
    expect(canRate(pending, open)).toBe(false);
    expect(canRate(mentor2, taken)).toBe(false);
  });

  it("a mentor's reply takes the thread; a student's waits for the mentor", () => {
    expect(afterMessage(mentor, open)).toEqual({ status: "ANSWERED", assignedMentorId: "m1" });
    expect(afterMessage(student, taken)).toEqual({ status: "ASSIGNED", assignedMentorId: "m1" });
    expect(afterMessage(student, open)).toEqual({ status: "OPEN", assignedMentorId: null });
  });
});

describe("redaction", () => {
  it("keeps the original for moderators and hides contact details from everyone else", () => {
    for (const text of [
      "call me on 0300 1234567",
      "my number is +92 321 7654321",
      "email sara@example.com",
      "find me @sara_builds",
      "see www.example.pk",
    ]) {
      const m = storedMessage(text);
      expect(m.body).toBe(text);
      expect(m.redactedBody).toContain("[contact hidden]");
    }
    expect(storedMessage("the LED stays off").redactedBody).toBe("the LED stays off");
  });

  it("cleans the idea and the AI lines a question carries", () => {
    const project = getStarterProject("thirsty-plant-alarm")!;
    const context = cleanContext({
      idea: "plant alarm, text me 03001234567",
      plan: null,
      netlist: project.referenceCircuit!,
      code: "",
      aiLines: ["I wired the LED to D8.", "Ask sara@example.com"],
      testsPassed: false,
      safety: null,
    });
    expect(context.idea).not.toContain("03001234567");
    expect(context.aiLines[0]).toBe("I wired the LED to D8.");
    expect(context.aiLines[1]).not.toContain("sara@example.com");
    expect(threadTitle(context)).toBe(context.idea.slice(0, 80));
  });

  it("cleans the code, the plan's words and a part's settings too", () => {
    const project = getStarterProject("thirsty-plant-alarm")!;
    const netlist = project.referenceCircuit!;
    const context = cleanContext({
      idea: "plant alarm",
      plan: null,
      netlist: {
        ...netlist,
        components: netlist.components.map((c, i) =>
          i === 0 ? { ...c, props: { ...c.props, note: "call 03001234567" } } : c,
        ),
      },
      code: "// by sara, sara@example.com\nvoid setup() { pinMode(8, OUTPUT); }",
      aiLines: [],
      testsPassed: null,
      safety: null,
    });
    expect(context.code).not.toContain("sara@example.com");
    expect(context.code).toContain("void setup()");
    expect(JSON.stringify(context.netlist)).not.toContain("03001234567");
    // Numbers in the program are not phone numbers: the sketch must reach the mentor whole.
    const sums =
      "// call 03001234567\nfloat volts = raw * 0.48828125;\ndelay(1000000);\nlong big = 1000000.0;\n}";
    const kept = cleanContext({ ...context, code: sums }).code;
    expect(kept).not.toContain("03001234567");
    expect(kept).toContain("0.48828125");
    expect(kept).toContain("delay(1000000);");
    expect(kept.endsWith("long big = 1000000.0;\n}")).toBe(true);
    // A short text keeps its end too: the hidden contact is not paid for with the last words.
    const idea = cleanContext({ ...context, idea: "call 03001234567 pls" }).idea;
    expect(idea.endsWith("pls")).toBe(true);
    // Code with no contact in it is left exactly as it was written.
    const plain = cleanContext({ ...context, code: project.referenceCode ?? "" });
    expect(plain.code).toBe(project.referenceCode ?? "");
  });
});

describe("what each person sees", () => {
  const project = getStarterProject("thirsty-plant-alarm")!;
  const row: ThreadRow = {
    ...taken,
    id: "t1",
    reason: "failedFixes",
    title: "Thirsty Plant Alarm",
    createdAt: new Date("2026-12-24T10:00:00Z"),
    context: {
      idea: "plant alarm",
      plan: null,
      netlist: project.referenceCircuit!,
      code: project.referenceCode!,
      aiLines: ["The LED is on D7 but the code uses D8."],
      testsPassed: false,
      safety: null,
    },
    messages: [
      {
        id: "q",
        senderId: "s1",
        createdAt: new Date("2026-12-24T10:00:00Z"),
        sender: { role: "STUDENT", name: "sara_k" },
        ...storedMessage("Why is it dark? call 03001234567"),
      },
      {
        id: "a",
        senderId: "m1",
        createdAt: new Date("2026-12-24T10:05:00Z"),
        sender: { role: "MENTOR", name: "Ayesha" },
        ...storedMessage("Move the wire from D7 to D8."),
      },
    ],
    myRating: null,
    hasAiAnswer: true,
  };

  it("mentors never see who the student is, or their contact details", () => {
    const v = threadView(row, mentor);
    expect(v.messages[0]).toMatchObject({ from: "student", author: null, hidden: true });
    expect(v.messages[0]!.text).not.toContain("03001234567");
    expect(v.messages[1]).toMatchObject({ from: "mentor", author: "Ayesha", mine: true });
    expect(v.context?.code).toBe(project.referenceCode);
    expect(v.original).toBe(false);
  });

  it("the student sees the mentor's name, their own words redacted, and no copy of the project", () => {
    const v = threadView(row, student);
    expect(v.messages[0]).toMatchObject({ mine: true, hidden: true });
    expect(v.messages[1]!.author).toBe("Ayesha");
    expect(v.context).toBeNull();
    expect(v.can).toEqual({ reply: true, resolve: true, rate: false });
  });

  it("the mentor checks the AI's answer only when there is one", () => {
    expect(threadView(row, mentor).can.rate).toBe(true);
    expect(threadView({ ...row, hasAiAnswer: false }, mentor).can.rate).toBe(false);
  });

  it("admins see the original text and who wrote it", () => {
    const v = threadView(row, admin);
    expect(v.messages[0]!.author).toBe("sara_k");
    expect(v.messages[0]!.text).toContain("03001234567");
    expect(v.original).toBe(true);
  });

  it("a summary shows the question with contact details hidden", () => {
    const s = threadSummary(row, student);
    expect(s.question).not.toContain("03001234567");
    expect(s.mine).toBe(true);
  });
});

describe("inputs", () => {
  const project = getStarterProject("thirsty-plant-alarm")!;
  const base = {
    reason: "requested",
    question: "Is my resistor right?",
    project: {
      idea: "plant alarm",
      plan: null,
      netlist: project.referenceCircuit!,
      code: "void setup(){}",
      aiLines: [],
      testsPassed: null,
      safety: null,
    },
  };

  it("accepts a question with its project, and nothing about the student", () => {
    const ok = AskSchema.parse({ ...base, name: "Sara", phone: "0300" });
    expect(ok).not.toHaveProperty("name");
    expect(ok).not.toHaveProperty("phone");
  });

  it("refuses unknown reasons, empty or huge questions and too many AI lines", () => {
    expect(AskSchema.safeParse({ ...base, reason: "gossip" }).success).toBe(false);
    expect(AskSchema.safeParse({ ...base, question: "  " }).success).toBe(false);
    expect(AskSchema.safeParse({ ...base, question: "x".repeat(1001) }).success).toBe(false);
    const lines = Array.from({ length: 13 }, () => "line");
    expect(
      AskSchema.safeParse({ ...base, project: { ...base.project, aiLines: lines } }).success,
    ).toBe(false);
  });

  it("reports and decisions need real ids", () => {
    expect(ReportSchema.safeParse({ messageId: "nope", reason: "rude words" }).success).toBe(false);
    expect(DecideSchema.safeParse({ userId: crypto.randomUUID(), decision: "ban" }).success).toBe(
      false,
    );
  });
});
