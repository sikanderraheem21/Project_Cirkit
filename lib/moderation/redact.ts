// Removes contact details from text a student writes, so nobody can be reached off the platform
// (brief §9). Plain functions, no Zod and no Node APIs, so the browser can use them too.

export const REDACTED = "[contact hidden]";

// Western, Arabic-Indic and Urdu (Extended Arabic-Indic) digits: Urdu keyboards type ۰۳۰۰…
const D = "[0-9٠-٩۰-۹]";

const PATTERNS: RegExp[] = [
  // Emails, and the spelled-out "name at gmail dot com" (only when "dot" is spelled out too, so
  // "kept at home.Works" is left alone).
  /[\p{L}0-9._%+-]+@[\p{L}0-9-]+(?:\.[\p{L}0-9-]+)+/giu,
  /[\p{L}0-9._%+-]+\s*(?:\(at\)|\[at\]|\bat\b)\s*[\p{L}0-9-]+(?:\s*(?:\(dot\)|\[dot\]|\bdot\b)\s*[a-z]{2,})+/giu,
  // Links: with a scheme, starting www., or a bare domain on a common ending.
  /\b(?:https?:\/\/|www\.)\S+/giu,
  /\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|pk|net|org|io|me|co|info|app|link|ly|gl|in)\b(?:\/\S*)?/giu,
  // Phone numbers: Pakistani mobiles (03xx xxxxxxx, +92 3xx…, 0092…), landlines with an area code in
  // brackets, and any other run of 7+ digits with spaces, dots or dashes between them.
  new RegExp(`(?:\\+|00)?(?:\\(${D}{2,5}\\)[\\s.-]?)?${D}(?:[\\s.-]?${D}){6,}`, "gu"),
  // Social handles: @name.
  /(?<![\p{L}0-9])@[\p{L}0-9_.]{2,30}/gu,
];

/** The text with every contact detail replaced, and whether anything was replaced. */
export function redactContacts(text: string): { text: string; redacted: boolean } {
  let out = text;
  for (const pattern of PATTERNS) out = out.replace(pattern, REDACTED);
  return { text: out, redacted: out !== text };
}
