// A resistor's value: the ones a student can pick in the lab, and how one is printed. Zod-free.

/** The same values the parts library's "Try it" offers for the resistor (data/parts/resistor.json). */
export const RESISTOR_VALUES = [47, 100, 220, 330, 1000, 10000] as const;

/** "220 Ω", "10 kΩ": a resistor's value as it is printed beside the symbol. */
export function ohmsLabel(value: number | string | undefined): string | null {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return null;
  if (n >= 1_000_000) return `${+(n / 1_000_000).toFixed(1)} MΩ`;
  if (n >= 1000) return `${+(n / 1000).toFixed(1)} kΩ`;
  return `${n} Ω`;
}
