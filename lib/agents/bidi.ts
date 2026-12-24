const LRI = "\u2066";
const PDI = "\u2069";

/**
 * A run of Latin text inside Urdu: starts with a letter, digit, `_`, `#` or `/`, may hold spaces
 * and code punctuation, and ends on a letter, digit or closing bracket/quote. So "digitalWrite(LED,
 * HIGH)" or "200 ms" is one run, and a trailing full stop stays outside.
 */
const LATIN_RUN = /[A-Za-z0-9_#/][\x20-\x7E]*[A-Za-z0-9_)\]}"']|[A-Za-z0-9_]/g;

/**
 * Wraps each Latin run in Urdu text in Unicode isolates (U+2066 … U+2069), so code like
 * "tone(BUZZER, 1000, 200)" keeps its left-to-right order inside right-to-left text.
 * Same convention as messages/ur.json. Existing isolates are removed first, so it is safe to run twice.
 */
export function isolateLatinRuns(text: string): string {
  return text
    .replaceAll(LRI, "")
    .replaceAll(PDI, "")
    .replace(LATIN_RUN, (run) => LRI + run + PDI);
}
