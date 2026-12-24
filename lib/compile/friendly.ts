// Plain-language help for the compiler errors beginners hit most. Deterministic and offline:
// the UI turns { key, params } into English or Urdu from messages/*.json ("workspace.friendly").
// Zod-free: used by client components.

export type FriendlyKey =
  | "missingSemicolon"
  | "notDeclared"
  | "notDeclaredSuggest"
  | "missingBrace"
  | "missingParen"
  | "notAType"
  | "missingLibrary"
  | "redefinition"
  | "tooFewArgs"
  | "tooManyArgs"
  | "strayCharacter"
  | "outsideFunction"
  | "missingValue";

export type Friendly = { key: FriendlyKey; params: Record<string, string> };

/** Names students often mistype (wrong capitals, missing letters). */
const KNOWN_NAMES = [
  "pinMode",
  "digitalWrite",
  "digitalRead",
  "analogRead",
  "analogWrite",
  "delay",
  "millis",
  "tone",
  "noTone",
  "map",
  "constrain",
  "random",
  "pulseIn",
  "Serial",
  "HIGH",
  "LOW",
  "INPUT",
  "OUTPUT",
  "INPUT_PULLUP",
  "LED_BUILTIN",
];

function editDistance(a: string, b: string): number {
  const dp = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0]!;
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j]!;
      dp[j] = Math.min(dp[j]! + 1, dp[j - 1]! + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return dp[b.length]!;
}

/** The Arduino name the student probably meant, if one is close enough. */
export function suggestName(name: string): string | null {
  let best: string | null = null;
  let bestScore = Infinity;
  for (const known of KNOWN_NAMES) {
    if (known === name) return null;
    // Capitals only (digitalwrite) count as a near-perfect match.
    const score = known.toLowerCase() === name.toLowerCase() ? 0 : editDistance(name, known);
    if (score < bestScore) {
      best = known;
      bestScore = score;
    }
  }
  const limit = name.length <= 4 ? 1 : 2;
  return best && bestScore <= limit ? best : null;
}

/** Strips the quotes gcc puts around names: ‘foo’, 'foo' or "foo". */
const NAME = "[‘'\"`]([^’'\"`]+)[’'\"`]";

const RULES: { re: RegExp; make: (m: RegExpExecArray) => Friendly }[] = [
  { re: /expected ['‘]?;['’]? before/, make: () => ({ key: "missingSemicolon", params: {} }) },
  {
    re: new RegExp(`${NAME} was not declared in this scope`),
    make: (m): Friendly => {
      const name = m[1]!;
      const suggestion = suggestName(name);
      return suggestion
        ? { key: "notDeclaredSuggest", params: { name, suggestion } }
        : { key: "notDeclared", params: { name } };
    },
  },
  {
    re: /expected ['‘]?\}['’]? at end of input/,
    make: () => ({ key: "missingBrace", params: {} }),
  },
  // A missing } makes the next function look like it is inside the previous one.
  {
    re: /a function-definition is not allowed here/,
    make: () => ({ key: "missingBrace", params: {} }),
  },
  { re: /expected ['‘]?\)['’]? before/, make: () => ({ key: "missingParen", params: {} }) },
  {
    re: new RegExp(`${NAME} does not name a type`),
    make: (m) => ({ key: "notAType", params: { name: m[1]! } }),
  },
  {
    re: /([\w./-]+\.h): No such file or directory/,
    make: (m) => ({ key: "missingLibrary", params: { name: m[1]! } }),
  },
  {
    re: new RegExp(`redefinition of ${NAME}`),
    make: (m) => ({ key: "redefinition", params: { name: m[1]!.replace(/^(?:const )?\w+ /, "") } }),
  },
  {
    re: new RegExp(`too few arguments to function ${NAME}`),
    make: (m) => ({
      key: "tooFewArgs",
      params: { name: m[1]!.replace(/\(.*$/, "").replace(/^.* /, "") },
    }),
  },
  {
    re: new RegExp(`too many arguments to function ${NAME}`),
    make: (m) => ({
      key: "tooManyArgs",
      params: { name: m[1]!.replace(/\(.*$/, "").replace(/^.* /, "") },
    }),
  },
  { re: /stray ['‘]\\?\d*['’] in program/, make: () => ({ key: "strayCharacter", params: {} }) },
  {
    re: /expected (?:unqualified-id|declaration) before/,
    make: () => ({ key: "outsideFunction", params: {} }),
  },
  { re: /expected primary-expression before/, make: () => ({ key: "missingValue", params: {} }) },
];

/** A friendly explanation for a compiler message, or null when we have none for it. */
export function friendlyError(message: string): Friendly | null {
  for (const rule of RULES) {
    const m = rule.re.exec(message);
    if (m) return rule.make(m);
  }
  return null;
}
