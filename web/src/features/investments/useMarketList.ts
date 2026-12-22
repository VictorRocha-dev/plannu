import { withBase } from "@/config/app-base";
import { useEffect, useState } from "react";
import type { MarketAsset, QuotedClass } from "@/server/api/market-types";

const FAILED = "Não foi possível carregar a lista. Confira a conexão e tente de novo.";
/** Waits for the typing to stop before asking again. */
const TYPING_MS = 300;

type Loaded = { key: string; assets: MarketAsset[]; total: number | null; error: string | null };

const empty = (key: string): Loaded => ({ key, assets: [], total: null, error: null });

/**
 * The market of one kind, a page at a time, filtered by what is typed. A new kind or text cancels the request before it;
 * `more` asks for the next page (the end of the list calls it while scrolling).
 */
export function useMarketList(assetClass: QuotedClass, text: string, pageSize = 40) {
  const query = text.trim();
  const key = `${assetClass}\n${query}`;
  const [loaded, setLoaded] = useState<Loaded>(() => empty(key));
  const [wanted, setWanted] = useState({ key, count: pageSize });

  const current = loaded.key === key ? loaded : empty(key);
  const count = wanted.key === key ? wanted.count : pageSize;
  const offset = current.assets.length;
  const ended = current.total !== null && offset >= current.total;
  const needs = current.error === null && !ended && offset < count;

  useEffect(() => {
    if (!needs) return;
    const request = new AbortController();
    const timer = setTimeout(
      async () => {
        try {
          const res = await fetch(withBase(`/api/market/list?class=${assetClass}&q=${encodeURIComponent(query)}&offset=${offset}&limit=${pageSize}`), { signal: request.signal });
          const body = (await res.json().catch(() => null)) as { assets?: MarketAsset[]; total?: number; error?: string } | null;
          if (!res.ok || !body?.assets) throw new Error(body?.error ?? FAILED);
          const page = body.assets;
          setLoaded((before) => {
            const base = before.key === key ? before : empty(key);
            // An answer to a page that is no longer the next one is dropped.
            return base.assets.length === offset ? { key, assets: [...base.assets, ...page], total: body.total ?? page.length, error: null } : before;
          });
        } catch (err) {
          if (request.signal.aborted) return;
          setLoaded((before) => ({ ...(before.key === key ? before : empty(key)), error: err instanceof Error && err.message !== "Failed to fetch" ? err.message : FAILED }));
        }
      },
      offset === 0 && query ? TYPING_MS : 0,
    );
    return () => {
      clearTimeout(timer);
      request.abort();
    };
  }, [needs, key, assetClass, query, offset, pageSize]);

  return {
    assets: current.assets,
    /** Null until the first page arrives. */
    total: current.total,
    loading: needs,
    error: current.error,
    ended,
    more: () => {
      if (!ended && !needs) setWanted({ key, count: offset + pageSize });
    },
    retry: () => setLoaded((before) => (before.key === key ? { ...before, error: null } : before)),
  };
}
