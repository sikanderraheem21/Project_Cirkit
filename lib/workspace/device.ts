// The copy of a circuit and its code that this device keeps for a project that is not saved with
// an account. Browser only, Zod-free.

const CIRCUIT = "cirkit:circuit:";
const CODE = "cirkit:code:";

export const storageKey = (slug: string) => `${CIRCUIT}${slug}`;
export const codeKey = (slug: string) => `${CODE}${slug}`;

/**
 * Forgets every circuit and sketch kept on this device. Called on sign-out, so the next person on
 * a shared phone does not open the last person's work. Work that should last is saved with the
 * account (lib/saved).
 */
export function clearDeviceWork(): void {
  try {
    const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i));
    for (const key of keys) {
      if (key?.startsWith(CIRCUIT) || key?.startsWith(CODE)) localStorage.removeItem(key);
    }
  } catch {
    // Storage is blocked: there is nothing kept to forget.
  }
}
