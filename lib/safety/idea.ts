// A deterministic backstop for the Planner's own refusal (brief §9): ideas that need mains power
// or other dangerous energy are stopped before any AI runs. English, Urdu and Roman Urdu.
// Phrases, not single words, so "plug in the USB cable" or "AC" in "ACTIVE" do not trip it.

export type IdeaTopic = "mains" | "highVoltage" | "battery" | "weapon";

const PATTERNS: { topic: IdeaTopic; re: RegExp }[] = [
  // Mains: 220/230/240 V, wall sockets, the house supply.
  { topic: "mains", re: /\b(2[234]0|110|120)\s*-?\s*v(olts?)?\b/i },
  {
    topic: "mains",
    re: /\b(mains|wall\s*(socket|outlet|plug)|power\s*(socket|outlet)|house\s*wiring|ac\s*(mains|power|supply|current))\b/i,
  },
  { topic: "mains", re: /\b(bijli\s*ka\s*(socket|plug|board)|ghar\s*ki\s*bijli|wapda)\b/i },
  { topic: "mains", re: /(بجلی\s*کا\s*(ساکٹ|پلگ|بورڈ)|گھر\s*کی\s*بجلی|واپڈا|مین\s*سپلائی)/ },
  // High voltage.
  {
    topic: "highVoltage",
    re: /\b(high[\s-]*voltage|hv\s*(module|generator)|tesla\s*coil|stun\s*gun|taser|electric\s*fence)\b/i,
  },
  { topic: "highVoltage", re: /(ہائی\s*وولٹیج|کرنٹ\s*والی\s*باڑ)/ },
  // Opening or hacking lithium batteries.
  {
    topic: "battery",
    re: /\b(lithium|li-?ion|lipo|18650)\b.*\b(hack|open|cut|short|charge\s*hack|mod)\w*/i,
  },
  { topic: "battery", re: /\b(hack|open|cut|short)\w*\b.*\b(lithium|li-?ion|lipo|18650)\b/i },
  // Weapons.
  // Not "gun": a glue gun or heat gun is a normal craft tool.
  { topic: "weapon", re: /\b(weapons?|firearms?|pistol|bombs?|explosives?|detonat\w*)\b/i },
  { topic: "weapon", re: /(ہتھیار|بندوق|دھماکہ خیز|بارود)/ },
];

/** The first dangerous topic an idea mentions, or null when it is fine to plan. */
export function unsafeIdea(text: string): IdeaTopic | null {
  for (const { topic, re } of PATTERNS) if (re.test(text)) return topic;
  return null;
}
