import { withBase } from "@/config/app-base";
import { useEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import type { QuotedClass } from "@/server/api/market-types";

// Market data asked for many small things on screen at once (prices of the coins in a list, the lines of the highlights).
// Asked a few at a time, once per page visit, so a page full of rows does not flood the server.

type RowQuote = { price: number; change: number | null };

/** By URL. Null: asked and not found. */
const known = new Map<string, unknown>();
const parsers = new Map<string, (body: unknown) => unknown>();
const queue: string[] = [];
const running = new Set<string>();
const listeners = new Set<() => void>();
const AT_ONCE = 2;
/** Pause between two requests, so a fast scroll does not flood the server. */
const SPACING_MS = 120;

function pump() {
  while (running.size < AT_ONCE && queue.length) {
    const url = queue.shift()!;
    running.add(url);
    fetch(withBase(url))
      .then((res) => (res.ok ? res.json() : null))
      .then((body) => known.set(url, body === null ? null : (parsers.get(url)?.(body) ?? null)))
      .catch(() => known.set(url, null))
      .finally(() => {
        running.delete(url);
        listeners.forEach((l) => l());
        setTimeout(pump, SPACING_MS);
      });
  }
}

function request(url: string, parse: (body: unknown) => unknown) {
  if (known.has(url) || running.has(url) || queue.includes(url)) return;
  parsers.set(url, parse);
  queue.push(url);
  pump();
}

/** Something that left the screen before its turn gives the place back. */
function cancel(url: string) {
  const at = queue.indexOf(url);
  if (at >= 0) queue.splice(at, 1);
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** The answer for a URL, asked while `wanted`. Undefined while unknown, null when not found. */
function useThrottled<T>(url: string, wanted: boolean, parse: (body: unknown) => T | null): T | null | undefined {
  useEffect(() => {
    if (!wanted) return;
    request(url, parse as (body: unknown) => unknown);
    return () => cancel(url);
    // `parse` is the same for a URL.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted, url]);
  return useSyncExternalStore(
    subscribe,
    () => known.get(url) as T | null | undefined,
    () => undefined,
  );
}

/** True while the element is on screen (or near it). */
function useInView(ref: RefObject<Element | null>, enabled: boolean) {
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!enabled || !element) return;
    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { rootMargin: "120px 0px" });
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref, enabled]);
  return inView;
}

const readQuote = (body: unknown): RowQuote | null => {
  const quote = (body as { quote: { price: number; previous: number | null } | null }).quote;
  return quote ? { price: quote.price, change: quote.previous ? quote.price / quote.previous - 1 : null } : null;
};

/** The price of a row that has none, fetched while the row is on screen. Undefined while unknown. */
export function useVisibleQuote(assetClass: QuotedClass, symbol: string, needed: boolean) {
  const ref = useRef<HTMLLIElement>(null);
  const inView = useInView(ref, needed);
  const quote = useThrottled(`/api/market/quote?class=${assetClass}&symbol=${encodeURIComponent(symbol)}`, needed && inView, readQuote);
  return { ref, quote };
}
