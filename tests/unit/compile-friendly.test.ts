import { describe, expect, it } from "vitest";
import { friendlyError, suggestName } from "@/lib/compile/friendly";

// Messages copied from real arduino-cli (avr-gcc 7.3) output.
describe("friendly compiler errors", () => {
  it.each([
    ["expected ';' before '}' token", "missingSemicolon", {}],
    ["'x' was not declared in this scope", "notDeclared", { name: "x" }],
    [
      "'digitalwrite' was not declared in this scope",
      "notDeclaredSuggest",
      { name: "digitalwrite", suggestion: "digitalWrite" },
    ],
    [
      "'digitalWrit' was not declared in this scope",
      "notDeclaredSuggest",
      { name: "digitalWrit", suggestion: "digitalWrite" },
    ],
    ["a function-definition is not allowed here before '{' token", "missingBrace", {}],
    ["expected '}' at end of input", "missingBrace", {}],
    ["expected ')' before ';' token", "missingParen", {}],
    ["'Int' does not name a type; did you mean 'int'?", "notAType", { name: "Int" }],
    ["NoSuch.h: No such file or directory", "missingLibrary", { name: "NoSuch.h" }],
    ["redefinition of 'int a'", "redefinition", { name: "a" }],
    [
      "too few arguments to function 'void pinMode(uint8_t, uint8_t)'",
      "tooFewArgs",
      { name: "pinMode" },
    ],
    [
      "too many arguments to function 'void delay(long unsigned int)'",
      "tooManyArgs",
      { name: "delay" },
    ],
    ["stray '\\342' in program", "strayCharacter", {}],
    ["expected declaration before '}' token", "outsideFunction", {}],
    ["expected primary-expression before ';' token", "missingValue", {}],
  ])("%s", (message, key, params) => {
    expect(friendlyError(message)).toEqual({ key, params });
  });

  it("returns null for messages it does not know", () => {
    expect(friendlyError("invalid use of template-name")).toBeNull();
  });
});

describe("name suggestions", () => {
  it("catches wrong capitals and small typos, but not unrelated names", () => {
    expect(suggestName("digitalwrite")).toBe("digitalWrite");
    expect(suggestName("pinmode")).toBe("pinMode");
    expect(suggestName("analgRead")).toBe("analogRead");
    expect(suggestName("serial")).toBe("Serial");
    expect(suggestName("moisture")).toBeNull();
    expect(suggestName("x")).toBeNull();
    expect(suggestName("delay")).toBeNull();
  });
});
