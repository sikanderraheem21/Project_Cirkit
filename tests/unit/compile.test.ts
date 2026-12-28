import { describe, expect, it, vi } from "vitest";
import blankSketch from "@/data/sketches/blank.json";
import manifest from "@/fixtures/hex/manifest.json";
import { ARENA_SKETCHES } from "@/lib/arena/programs";
import { compileSketch } from "@/lib/compile/compile";
import { parseDiagnostics } from "@/lib/compile/diagnostics";
import { normaliseSource, sourceHash } from "@/lib/compile/hash";
import { unsafeIncludes } from "@/lib/compile/includes";
import { CompileRequestSchema, MAX_SOURCE_BYTES } from "@/lib/compile/schema";
import { STARTER_PROJECTS } from "@/lib/projects";

const reference = STARTER_PROJECTS.find((p) => p.slug === "thirsty-plant-alarm")!.referenceCode!;
const OTHER = "void setup() {}\nvoid loop() {}\n";

/** A fake compiler service that answers with `body` and records what it was sent. */
function fakeService(body: unknown, status = 200) {
  return vi.fn<typeof fetch>(async () => Response.json(body, { status }));
}

describe("source hash", () => {
  it("ignores line endings and trailing spaces", () => {
    expect(normaliseSource("a  \r\nb\t\r\n\r\n")).toBe("a\nb\n");
    expect(sourceHash("x();\r\n")).toBe(sourceHash("x();   \n\n"));
    expect(sourceHash("x();")).not.toBe(sourceHash("y();"));
  });

  it("every project and starter sketch has a precompiled fixture (run pnpm hex:fixtures)", () => {
    const withCode = STARTER_PROJECTS.filter((p) => p.referenceCode);
    for (const p of withCode) {
      expect(manifest[sourceHash(p.referenceCode!) as keyof typeof manifest]?.slug).toBe(p.slug);
    }
    // Starter sketches (the blank project) are precompiled too, so they run offline.
    expect(manifest[sourceHash(blankSketch.code) as keyof typeof manifest]?.slug).toBe("blank");
    // So are the arena's programs (lib/arena/programs.ts).
    for (const sketch of ARENA_SKETCHES) {
      expect(manifest[sourceHash(sketch.code) as keyof typeof manifest]?.slug).toBe(sketch.slug);
    }
    expect(Object.keys(manifest)).toHaveLength(withCode.length + 1 + ARENA_SKETCHES.length);
  });
});

describe("request schema", () => {
  it("accepts code up to 64 KB and refuses more", () => {
    expect(CompileRequestSchema.safeParse({ source: "a".repeat(MAX_SOURCE_BYTES) }).success).toBe(
      true,
    );
    expect(
      CompileRequestSchema.safeParse({ source: "a".repeat(MAX_SOURCE_BYTES + 1) }).success,
    ).toBe(false);
    expect(CompileRequestSchema.safeParse({ source: "" }).success).toBe(false);
    expect(CompileRequestSchema.safeParse({ code: "x" }).success).toBe(false);
  });

  it("counts bytes, not characters (Urdu comments are 2 bytes a letter)", () => {
    const urdu = "ب".repeat(MAX_SOURCE_BYTES / 2 + 1);
    expect(CompileRequestSchema.safeParse({ source: urdu }).success).toBe(false);
  });
});

describe("#include checks", () => {
  it("allows library headers by name", () => {
    expect(
      unsafeIncludes(
        '#include <Servo.h>\n#include "DHT.h"\n#include <avr/io.h>\n  #  include <Wire.h>',
      ),
    ).toEqual([]);
  });

  it("refuses paths that could read server files", () => {
    const src = [
      "#include </etc/passwd>",
      '#include "../../secret.h"',
      "#include <~/x.h>",
      '#include "C:\\\\x.h"',
      "#include <a/../../b.h>",
      "#include PATH_MACRO",
      "#include <>",
    ].join("\n");
    expect(unsafeIncludes(src).map((p) => p.line)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it.each([
    ['/**/ #include "/etc/passwd"', "after a comment"],
    ['/*\n*/ #include "/etc/passwd"', "after a comment that began on another line"],
    ['#/**/include "/etc/passwd"', "a comment inside the directive"],
    ['#inc\\\nlude "/etc/passwd"', "split over two lines"],
    ['%:include "/etc/passwd"', "the other spelling of #"],
    ['#import "/etc/passwd"', "#import"],
    ['#include_next "/etc/passwd"', "#include_next"],
    ['#line 1 "/etc/passwd"', "#line, which quotes the file in errors"],
    ['# 1 "/etc/passwd"', "a line marker"],
    ['asm(".incbin \\"/etc/passwd\\"");', "inline assembly"],
    ["#define A(x, y) x##y", "building a word from pieces"],
    ['__attribute__((section("x"))) int a;', "a section name, which is copied into the assembly"],
  ])("refuses %j (%s)", (src) => {
    expect(unsafeIncludes(src)).not.toEqual([]);
  });

  it("allows ordinary directives, banners and long macros", () => {
    const src = [
      "//######## Pins ########",
      "/* ## Setup ## */",
      "#define LED 8",
      "#define BLINK() \\",
      "  digitalWrite(LED, HIGH)",
      "#ifdef DEBUG",
      "#endif",
      "int colour = 0; // #1 choice",
      'Serial.println("#include me");',
    ].join("\n");
    expect(unsafeIncludes(src)).toEqual([]);
  });

  it("allows every sketch we ship", () => {
    for (const p of STARTER_PROJECTS) expect(unsafeIncludes(p.referenceCode ?? "")).toEqual([]);
    for (const s of ARENA_SKETCHES) expect(unsafeIncludes(s.code)).toEqual([]);
  });
});

describe("compiler diagnostics", () => {
  it("keeps sketch errors with line numbers and drops library noise", () => {
    const out = [
      "sketch.ino: In function 'void loop()':",
      "sketch.ino:14:3: error: 'digitalWrit' was not declared in this scope",
      "/opt/arduino/x/Servo.cpp:20:1: error: something inside a library",
      "sketch.ino:9: warning: unused variable 'x' [-Wunused-variable]",
      "sketch.ino:14:3: error: 'digitalWrit' was not declared in this scope",
      "exit status 1",
    ].join("\n");
    expect(parseDiagnostics(out)).toEqual([
      {
        line: 14,
        column: 3,
        severity: "error",
        message: "'digitalWrit' was not declared in this scope",
      },
      {
        line: 9,
        column: null,
        severity: "warning",
        message: "unused variable 'x' [-Wunused-variable]",
      },
    ]);
  });
});

describe("compileSketch", () => {
  it("uses the precompiled fixture for reference code, without calling the compiler", async () => {
    const service = fakeService({});
    const r = await compileSketch(reference.replaceAll("\n", "\r\n"), { url: "http://c" }, service);
    expect(r).toMatchObject({ ok: true, from: "fixture" });
    expect(service).not.toHaveBeenCalled();
  });

  it("refuses unsafe includes before calling the compiler", async () => {
    const service = fakeService({});
    const r = await compileSketch('#include "../x.h"\n' + OTHER, { url: "http://c" }, service);
    expect(r).toMatchObject({ ok: false, reason: "invalid", diagnostics: [{ line: 1 }] });
    expect(service).not.toHaveBeenCalled();
  });

  it("is offline when there is no compiler and no fixture", async () => {
    expect(await compileSketch(OTHER, {})).toMatchObject({ ok: false, reason: "offline" });
  });

  it("sends the code and token to the compiler and returns its hex", async () => {
    const service = fakeService({ ok: true, hex: ":00000001FF\n", cached: false });
    const r = await compileSketch(OTHER, { url: "http://c:3300", token: "t" }, service);
    expect(r).toEqual({ ok: true, hex: ":00000001FF\n", from: "compiler", diagnostics: [] });
    const [url, init] = service.mock.calls[0]!;
    expect(String(url)).toBe("http://c:3300/compile");
    expect(JSON.parse(String(init?.body))).toEqual({ source: OTHER });
    expect(new Headers(init?.headers).get("authorization")).toBe("Bearer t");
  });

  it("turns compiler output into diagnostics", async () => {
    const service = fakeService({
      ok: false,
      reason: "compile-error",
      output: "sketch.ino:2:1: error: expected ';' before '}' token\n",
    });
    expect(await compileSketch(OTHER, { url: "http://c" }, service)).toEqual({
      ok: false,
      reason: "compile-error",
      diagnostics: [
        { line: 2, column: 1, severity: "error", message: "expected ';' before '}' token" },
      ],
    });
  });

  it("explains errors outside the sketch, like a missing library", async () => {
    const service = fakeService({
      ok: false,
      reason: "compile-error",
      output: "fatal error: Foo.h: No such file or directory\ncompilation terminated.",
    });
    const r = await compileSketch(OTHER, { url: "http://c" }, service);
    expect(r).toMatchObject({
      ok: false,
      diagnostics: [{ line: null, message: expect.stringMatching(/Foo\.h/) }],
    });
  });

  it("treats a strange or failed reply as offline", async () => {
    expect(
      await compileSketch(OTHER, { url: "http://c" }, fakeService({ hello: 1 })),
    ).toMatchObject({
      reason: "offline",
    });
    const down = vi.fn<typeof fetch>(async () => {
      throw new TypeError("fetch failed");
    });
    expect(await compileSketch(OTHER, { url: "http://c" }, down)).toMatchObject({
      reason: "offline",
    });
  });
});
