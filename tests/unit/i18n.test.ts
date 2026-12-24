import { describe, expect, it } from "vitest";
import en from "@/messages/en.json";
import ur from "@/messages/ur.json";
import { localeDirection, routing } from "@/i18n/routing";

function keys(obj: object, prefix = ""): string[] {
  return Object.entries(obj).flatMap(([k, v]) =>
    v !== null && typeof v === "object" ? keys(v, `${prefix}${k}.`) : [`${prefix}${k}`],
  );
}

describe("i18n", () => {
  it("supports English and Urdu, English by default", () => {
    expect(routing.locales).toEqual(["en", "ur"]);
    expect(routing.defaultLocale).toBe("en");
  });

  it("lays Urdu out right to left", () => {
    expect(localeDirection("ur")).toBe("rtl");
    expect(localeDirection("en")).toBe("ltr");
  });

  it("has an Urdu string for every English string", () => {
    expect(keys(ur).sort()).toEqual(keys(en).sort());
  });
});
