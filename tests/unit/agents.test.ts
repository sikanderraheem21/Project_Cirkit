import { describe, expect, it, vi } from "vitest";
import blankSketch from "@/data/sketches/blank.json";
import { isolateLatinRuns } from "@/lib/agents/bidi";
import { classifyError, type AskResult, type AskStructured } from "@/lib/agents/claude";
import { DEMO_EXPLANATIONS, demoSketchCode, findDemoExplanation } from "@/lib/agents/demo";
import { buildExplainPrompt, TUTOR_EXPLAIN_SYSTEM } from "@/lib/agents/prompts/tutor";
import { ExplainRequestSchema, MAX_EXPLAIN_BYTES, type ExplainRequest } from "@/lib/agents/schema";
import { cleanModelExplanation, demoModeFromEnv, explainCode } from "@/lib/agents/tutor";
import { getStarterProject } from "@/lib/projects";

const plantCode = getStarterProject("thirsty-plant-alarm")!.referenceCode!;
const editedCode = plantCode.replace("520", "300");

const req = (over: Partial<ExplainRequest> = {}): ExplainRequest => ({
  code: plantCode,
  locale: "en",
  projectSlug: "thirsty-plant-alarm",
  selection: null,
  ...over,
});

const fakeAsk = (...results: AskResult[]) => {
  const fn = vi.fn<AskStructured>();
  for (const r of results) fn.mockResolvedValueOnce(r);
  return fn;
};

const goodOutput = {
  summary: "  Checks the soil and beeps when it is dry.  ",
  sections: [
    { fromLine: 2, toLine: 5, title: "Names", text: "These lines name the pins." },
    { fromLine: 16, toLine: 99, title: "Decide", text: "If the soil is dry, the LED turns on." },
    { fromLine: 40, toLine: 41, title: "Outside", text: "Not in the code." },
  ],
};

describe("ExplainRequestSchema", () => {
  it("accepts a normal request", () => {
    expect(ExplainRequestSchema.safeParse(req()).success).toBe(true);
  });
  it("refuses empty, too long or oddly shaped input", () => {
    expect(ExplainRequestSchema.safeParse(req({ code: "   \n" })).success).toBe(false);
    expect(
      ExplainRequestSchema.safeParse(req({ code: "x".repeat(MAX_EXPLAIN_BYTES + 1) })).success,
    ).toBe(false);
    expect(ExplainRequestSchema.safeParse(req({ projectSlug: "../etc" })).success).toBe(false);
    expect(ExplainRequestSchema.safeParse(req({ selection: { from: 5, to: 2 } })).success).toBe(
      false,
    );
    expect(ExplainRequestSchema.safeParse({ ...req(), locale: "fr" }).success).toBe(false);
  });
});

describe("recorded explanations", () => {
  it("cover both languages for each recorded sketch", () => {
    const keys = DEMO_EXPLANATIONS.map((d) => `${d.sketch}:${d.locale}`).sort();
    expect(keys).toEqual([
      "blank:en",
      "blank:ur",
      "thirsty-plant-alarm:en",
      "thirsty-plant-alarm:ur",
    ]);
  });

  it("point at real, non-blank lines of their sketch", () => {
    for (const d of DEMO_EXPLANATIONS) {
      const lines = demoSketchCode(d.sketch)!.split("\n");
      for (const s of d.explanation.sections) {
        expect(s.toLine, `${d.sketch} ${s.title}`).toBeLessThanOrEqual(lines.length);
        expect(lines[s.fromLine - 1]?.trim(), `${d.sketch} ${s.title}`).not.toBe("");
      }
    }
  });

  it("keep Latin text inside bidi isolates in Urdu", () => {
    for (const d of DEMO_EXPLANATIONS.filter((x) => x.locale === "ur")) {
      const e = d.explanation;
      for (const text of [e.summary, ...e.sections.flatMap((s) => [s.title, s.text])]) {
        const outside = text.replace(/\u2066[^\u2069]*\u2069/g, "");
        expect(outside, text).not.toMatch(/[A-Za-z0-9]/);
      }
    }
  });

  it("are found by code, ignoring line endings, and not after an edit", () => {
    expect(findDemoExplanation(plantCode.replace(/\n/g, "\r\n"), "ur")).not.toBeNull();
    expect(findDemoExplanation(blankSketch.code, "en")).not.toBeNull();
    expect(findDemoExplanation(editedCode, "en")).toBeNull();
  });
});

describe("explainCode", () => {
  it("replays the recording for unchanged starter code, without calling the model", async () => {
    const ask = fakeAsk();
    const res = await explainCode(req({ locale: "ur" }), { demoMode: false, ask });
    expect(res.ok && res.source).toBe("demo");
    expect(ask).not.toHaveBeenCalled();
  });

  it("keeps only the recorded sections that touch the selection", async () => {
    const res = await explainCode(req({ selection: { from: 17, to: 18 } }), {
      demoMode: true,
      ask: fakeAsk(),
    });
    expect(res.ok && res.explanation.sections.map((s) => [s.fromLine, s.toLine])).toEqual([
      [16, 21],
    ]);
  });

  it("in demo mode, says so for edited code and never calls the model", async () => {
    const ask = fakeAsk();
    const res = await explainCode(req({ code: editedCode }), { demoMode: true, ask });
    expect(res).toEqual({ ok: false, reason: "demoOnly" });
    expect(ask).not.toHaveBeenCalled();
  });

  it("asks the model for edited code, with only code, title and language", async () => {
    const ask = fakeAsk({ ok: true, output: goodOutput });
    const res = await explainCode(req({ code: editedCode }), { demoMode: false, ask });
    expect(res.ok && res.source).toBe("live");
    // Out-of-range sections are dropped and long ranges are clipped to the code.
    expect(res.ok && res.explanation.sections.map((s) => [s.fromLine, s.toLine])).toEqual([
      [2, 5],
      [16, 24],
    ]);
    expect(res.ok && res.explanation.summary).toBe("Checks the soil and beeps when it is dry.");
    const { system, user } = ask.mock.calls[0]![0];
    expect(system).toBe(TUTOR_EXPLAIN_SYSTEM);
    expect(user).toContain("Project: Thirsty Plant Alarm");
    expect(user).toContain("Write in: English");
    expect(user).toContain(" 5| const int DRY = 300;");
  });

  it("asks again once when the answer fails the checks, then gives up", async () => {
    const ask = fakeAsk(
      { ok: true, output: { summary: "", sections: [] } },
      { ok: true, output: { nope: true } },
    );
    const res = await explainCode(req({ code: editedCode }), { demoMode: false, ask });
    expect(res).toEqual({ ok: false, reason: "badReply" });
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it("does not ask again when the API is busy or offline", async () => {
    const ask = fakeAsk({ ok: false, reason: "busy" });
    const res = await explainCode(req({ code: editedCode }), { demoMode: false, ask });
    expect(res).toEqual({ ok: false, reason: "busy" });
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it("refuses a selection past the end of the code", async () => {
    const ask = fakeAsk();
    const res = await explainCode(req({ code: editedCode, selection: { from: 90, to: 95 } }), {
      demoMode: false,
      ask,
    });
    expect(res.ok).toBe(false);
    expect(!res.ok && res.reason).toBe("invalid");
    expect(ask).not.toHaveBeenCalled();
  });
});

describe("cleanModelExplanation", () => {
  it("adds bidi isolates to Urdu answers", () => {
    const e = cleanModelExplanation(
      {
        summary: "یہ پروگرام pin 8 پر LED جلاتا ہے۔",
        sections: [
          { fromLine: 1, toLine: 1, title: "نام", text: "digitalWrite(LED, HIGH) چلاتا ہے۔" },
        ],
      },
      3,
      null,
      "ur",
    );
    expect(e?.summary).toBe("یہ پروگرام \u2066pin 8\u2069 پر \u2066LED\u2069 جلاتا ہے۔");
    expect(e?.sections[0]?.text).toBe("\u2066digitalWrite(LED, HIGH)\u2069 چلاتا ہے۔");
  });

  it("drops sections outside the selection and fails if none are left", () => {
    expect(cleanModelExplanation(goodOutput, 24, { from: 3, to: 3 }, "en")?.sections).toHaveLength(
      1,
    );
    expect(cleanModelExplanation(goodOutput, 24, { from: 10, to: 12 }, "en")).toBeNull();
  });

  it("rejects text that is too long to show", () => {
    const long = { ...goodOutput, summary: "word ".repeat(200) };
    expect(cleanModelExplanation(long, 24, null, "en")).toBeNull();
  });
});

describe("helpers", () => {
  it("isolateLatinRuns is safe to run twice and leaves English punctuation outside", () => {
    const once = isolateLatinRuns("قدر 520 ہے۔ tone(BUZZER, 1000, 200).");
    expect(once).toBe("قدر \u2066520\u2069 ہے۔ \u2066tone(BUZZER, 1000, 200)\u2069.");
    expect(isolateLatinRuns(once)).toBe(once);
  });

  it("buildExplainPrompt numbers lines and names the selection", () => {
    const p = buildExplainPrompt({
      code: "a\r\nb",
      locale: "ur",
      projectTitle: null,
      selection: { from: 2, to: 2 },
    });
    expect(p).toContain("<sketch>\n1| a\n2| b\n</sketch>");
    expect(p).toContain("Write in: Urdu");
    expect(p).toContain("lines 2 to 2");
    expect(p).toContain("The student's own project");
  });

  it("demo mode is on unless DEMO_MODE is false", () => {
    expect(demoModeFromEnv(undefined)).toBe(true);
    expect(demoModeFromEnv("true")).toBe(true);
    expect(demoModeFromEnv(" FALSE ")).toBe(false);
  });

  it("an unknown error means the tutor is offline", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(classifyError(new Error("fetch failed"))).toBe("offline");
  });
});
