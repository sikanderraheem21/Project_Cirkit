// A small fixed-window limit on sign-in attempts, so passwords cannot be guessed quickly.
// In memory: on a single server it works as is; on Vercel each instance keeps its own count.

export type Limiter = { hit(key: string, nowMs?: number): boolean };

/** `hit` returns false once `max` attempts were made for `key` within `windowMs`. */
export function createLimiter(max: number, windowMs: number): Limiter {
  const windows = new Map<string, { count: number; resetAt: number }>();
  return {
    hit(key, nowMs = Date.now()) {
      const w = windows.get(key);
      if (!w || w.resetAt <= nowMs) {
        windows.set(key, { count: 1, resetAt: nowMs + windowMs });
        if (windows.size > 10_000) {
          for (const [k, v] of windows) if (v.resetAt <= nowMs) windows.delete(k);
        }
        return true;
      }
      w.count += 1;
      return w.count <= max;
    },
  };
}
