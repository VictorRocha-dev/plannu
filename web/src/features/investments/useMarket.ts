import { withBase } from "@/config/app-base";
import { useEffect, useState } from "react";

const FAILED = "Não foi possível falar com o servidor. Confira a conexão e tente de novo.";

type Answer<T> = { key: string; data: T | null; error: string | null };

/**
 * Reads one of the /api/market routes. A new address cancels the request before it, and `delay` waits for the typing to stop.
 * Null while loading or with no address. The server's words come as they are when it refuses.
 */
export function useMarket<T>(url: string | null, delay = 0) {
  const [answer, setAnswer] = useState<Answer<T> | null>(null);
  const [attempt, setAttempt] = useState(0);
  const key = url === null ? null : `${attempt} ${url}`;

  useEffect(() => {
    if (url === null || key === null) return;
    const request = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(withBase(url), { signal: request.signal });
        const body = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
        // A route may answer null on purpose (nothing to show yet).
        if (res.ok) setAnswer({ key, data: body, error: null });
        else setAnswer({ key, data: null, error: body?.error ?? FAILED });
      } catch {
        if (!request.signal.aborted) setAnswer({ key, data: null, error: FAILED });
      }
    }, delay);
    return () => {
      clearTimeout(timer);
      request.abort();
    };
  }, [key, url, delay]);

  const current = answer?.key === key ? answer : null;
  return { data: current?.data ?? null, error: current?.error ?? null, loading: url !== null && current === null, retry: () => setAttempt((n) => n + 1) };
}
