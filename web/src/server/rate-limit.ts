// Simple limits on how often a person or an address may do expensive things (send a sign-in link, upload, import, ask for
// market data). In memory, per server instance: enough to stop a loop or a careless script, not a distributed attack.
// Behind an interface, so a shared store (Redis, Upstash) can take its place.

export interface RateLimiter {
  /** Counts one more use of `key`; false when the limit of the window is already reached. */
  take(key: string, now?: number): boolean;
}

export function memoryRateLimiter({ limit, windowMs, maxKeys = 10_000 }: { limit: number; windowMs: number; maxKeys?: number }): RateLimiter {
  const windows = new Map<string, { start: number; count: number }>();
  return {
    take(key, now = Date.now()) {
      const current = windows.get(key);
      if (!current || now - current.start >= windowMs) {
        if (!current && windows.size >= maxKeys) {
          for (const [k, w] of windows) if (now - w.start >= windowMs) windows.delete(k);
          if (windows.size >= maxKeys) {
            // Full: a key already at its limit is never forgotten, or flooding with new keys would reset one's own limit.
            const spare = [...windows].find(([, w]) => w.count < limit)?.[0];
            if (spare === undefined) return false;
            windows.delete(spare);
          }
        }
        windows.set(key, { start: now, count: 1 });
        return true;
      }
      if (current.count >= limit) return false;
      current.count += 1;
      return true;
    },
  };
}

export type LimitKind = "login" | "upload" | "import" | "market" | "demo";

const MINUTE = 60_000;
const g = globalThis as unknown as { plannuLimits?: Record<LimitKind, RateLimiter> };
const limiters = (g.plannuLimits ??= {
  login: memoryRateLimiter({ limit: 10, windowMs: 10 * MINUTE }),
  upload: memoryRateLimiter({ limit: 60, windowMs: 10 * MINUTE }),
  import: memoryRateLimiter({ limit: 30, windowMs: 10 * MINUTE }),
  market: memoryRateLimiter({ limit: 240, windowMs: MINUTE }),
  // Each /demo mints a token at Keycloak: a visitor needs one a visit.
  demo: memoryRateLimiter({ limit: 20, windowMs: 10 * MINUTE }),
});

/** Takes one use for each key (a user id, an e-mail, an address); false when any of them is over its limit. */
export function allow(kind: LimitKind, keys: (string | null | undefined)[]): boolean {
  let ok = true;
  for (const key of keys) if (key && !limiters[kind].take(`${kind}:${key}`)) ok = false;
  return ok;
}

/**
 * How many proxies of ours sit in front of the app and each add the address they saw to x-forwarded-for
 * (PLANNU_TRUSTED_PROXY_HOPS). 1 by default: the last entry is the one our own proxy wrote. Entries to its left come from the
 * caller and can be made up, so they are never used. 0: no proxy is trusted, and there is no address to limit by.
 */
function trustedHops(): number {
  const raw = Number.parseInt(process.env.PLANNU_TRUSTED_PROXY_HOPS ?? "", 10);
  return Number.isInteger(raw) && raw >= 0 && raw <= 10 ? raw : 1;
}

/** The client's address as our trusted proxy saw it: counted from the right of x-forwarded-for, never the first entry. */
export function clientAddress(headers: Headers, hops: number = trustedHops()): string | null {
  if (hops < 1) return null;
  const entries = (headers.get("x-forwarded-for") ?? "")
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
  if (entries.length > 0) return entries[Math.max(0, entries.length - hops)] ?? null;
  return headers.get("x-real-ip")?.trim() || null;
}

export const TOO_MANY = "Muitas tentativas em pouco tempo. Aguarde alguns minutos e tente de novo.";
