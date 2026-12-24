import { describe, expect, it } from "vitest";
import { REDACTED, redactContacts } from "@/lib/moderation/redact";

const hidden = (text: string) => redactContacts(text).text;

describe("redactContacts", () => {
  it.each([
    ["0300 1234567", "Pakistani mobile with a space"],
    ["0300-1234567", "Pakistani mobile with a dash"],
    ["03001234567", "Pakistani mobile, no spaces"],
    ["+92 300 1234567", "+92 country code"],
    ["+923001234567", "+92, no spaces"],
    ["0092 300 1234567", "0092 country code"],
    ["(042) 35761234", "Lahore landline with the area code in brackets"],
    ["۰۳۰۰۱۲۳۴۵۶۷", "Urdu digits"],
    ["٠٣٠٠١٢٣٤٥٦٧", "Arabic-Indic digits"],
  ])("hides %s (%s)", (number) => {
    expect(hidden(`Call me on ${number} please`)).toBe(`Call me on ${REDACTED} please`);
  });

  it.each(["ayesha.khan@gmail.com", "ayesha at gmail dot com", "ayesha (at) gmail (dot) com"])(
    "hides the email %s",
    (email) => {
      expect(hidden(`Email ${email}`)).toBe(`Email ${REDACTED}`);
    },
  );

  it.each([
    "https://wa.me/923001234567",
    "www.facebook.com/ayesha",
    "instagram.com/ayesha",
    "bit.ly/abc",
  ])("hides the link %s", (link) => {
    expect(hidden(`See ${link}`)).toBe(`See ${REDACTED}`);
  });

  it("hides social handles", () => {
    expect(hidden("DM @ayesha_k on insta")).toBe(`DM ${REDACTED} on insta`);
  });

  it("leaves ordinary part descriptions alone", () => {
    const text =
      "Old 5 V charger, 220 ohm resistors x10, works fine. Kept at home.Works with Arduino Uno on pin D8.";
    expect(redactContacts(text)).toEqual({ text, redacted: false });
  });

  it("leaves Urdu text alone", () => {
    const text = "پرانا چارجر، ٹھیک کام کرتا ہے۔ گلبرگ، لاہور";
    expect(redactContacts(text).redacted).toBe(false);
  });

  it("says when it hid something", () => {
    expect(redactContacts("ring 0300 1234567").redacted).toBe(true);
  });
});
