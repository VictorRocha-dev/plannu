import { addDays, type IsoDate } from "@/domain/dates";
import type { Rate, Rates } from "@/domain/investments";
import { normalizeText } from "@/lib/text";
import { marketQ, type Q } from "../sql";
import { LISTED_COINS } from "@/config/crypto";
import { isIntraday, type History, type HistoryRange, type MarketAsset, type MarketDataProvider, type Quote, type QuotedClass, type RateSeries } from "./types";

// Market data with the last answer kept in the database: a provider that is down leaves the page with what it had.
// The tables are shared by every user: `marketQ` sends the queries of a user's helper to the control database.

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
/** Bumped when MarketAsset gains fields, so an old stored list is not served without them. */
const B3_LIST_KEY = "b3-list:v2";
const TTL = { list: 12 * HOUR, quote: 15 * MINUTE, intraday: 15 * MINUTE, history: 6 * HOUR, rates: 6 * HOUR };

/** A provider that just failed is left alone for a while. */
const RETRY_AFTER = MINUTE;
const failures = new Map<string, number>();

export type Stored<T> = { data: T; /** Older than it should be. */ stale: boolean };

async function readStored<T>(q: Q, key: string, ttl: number, now: number): Promise<Stored<T> | null> {
  const row = await marketQ(q).get<{ payload: string; fetched_at: number }>("SELECT payload, fetched_at FROM market_cache WHERE key = ?", [key]);
  return row ? { data: JSON.parse(row.payload) as T, stale: now - row.fetched_at > ttl } : null;
}

/** Null when there is nothing stored and the provider did not answer. */
async function stored<T>(q: Q, key: string, ttl: number, load: () => Promise<T>): Promise<Stored<T> | null> {
  const now = Date.now();
  const before = await readStored<T>(q, key, ttl, now);
  if (before && !before.stale) return before;
  if (now - (failures.get(key) ?? -Infinity) < RETRY_AFTER) return before;
  let data: T;
  try {
    data = await load();
  } catch (err) {
    failures.set(key, now);
    console.warn(`Market data unavailable (${key})`, err instanceof Error ? err.message : err);
    return before;
  }
  failures.delete(key);
  try {
    await marketQ(q).run("INSERT INTO market_cache (key, payload, fetched_at) VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET payload = excluded.payload, fetched_at = excluded.fetched_at", [key, JSON.stringify(data), now]);
  } catch (err) {
    // A locked database only costs the cache.
    console.warn(`Market data not stored (${key})`, err instanceof Error ? err.message : err);
  }
  return { data, stale: false };
}

export const quoteKey = (assetClass: QuotedClass, symbol: string) => `quote:${assetClass === "crypto" ? "crypto" : "b3"}:${symbol}`;

export type QuotedAsset = { class: QuotedClass; symbol: string };

/** Last price of each asset, by `quoteKey`. With `refresh` off it only reads what is stored. */
export async function quotesOf(q: Q, provider: MarketDataProvider, assets: QuotedAsset[], refresh: boolean): Promise<Map<string, Stored<Quote>>> {
  const unique = [...new Map(assets.map((a) => [quoteKey(a.class, a.symbol), a]))];
  const found = await Promise.all(
    unique.map(async ([key, a]) => [key, await (refresh ? stored(q, key, TTL.quote, () => provider.quote(a.class, a.symbol)) : readStored<Quote>(q, key, TTL.quote, Date.now()))] as const),
  );
  return new Map(found.flatMap(([key, quote]) => (quote ? [[key, quote] as const] : [])));
}

const SEARCH_LIMIT = 20;

/** The code first, then the names that have the text. Null = the provider did not answer. */
export async function searchAssets(q: Q, provider: MarketDataProvider, assetClass: QuotedClass, text: string, limit = SEARCH_LIMIT): Promise<MarketAsset[] | null> {
  const wanted = normalizeText(text.trim().slice(0, 40));
  if (assetClass === "crypto") return wanted ? ((await stored(q, `crypto-search:${wanted}`, TTL.list, () => provider.searchCrypto(wanted)))?.data ?? null) : [];
  const all = await b3List(q, provider);
  if (!all) return null;
  const rank = (a: MarketAsset) => {
    const symbol = a.symbol.toLowerCase();
    return symbol === wanted ? 0 : symbol.startsWith(wanted) ? 1 : normalizeText(a.name).startsWith(wanted) ? 2 : 3;
  };
  return (
    all
      .filter((a) => a.class === assetClass && (a.symbol.toLowerCase().includes(wanted) || normalizeText(a.name).includes(wanted)))
      // The list comes with the most traded ones first, and the sort keeps that order inside each rank.
      .sort((a, b) => rank(a) - rank(b))
      .slice(0, limit)
  );
}

export async function historyOf(q: Q, provider: MarketDataProvider, asset: QuotedAsset, range: HistoryRange): Promise<History | null> {
  const ttl = isIntraday(range) ? TTL.intraday : TTL.history;
  return (await stored(q, `history:${quoteKey(asset.class, asset.symbol)}:${range}`, ttl, () => provider.history(asset.class, asset.symbol, range)))?.data ?? null;
}

export async function quoteOf(q: Q, provider: MarketDataProvider, asset: QuotedAsset): Promise<Stored<Quote> | null> {
  return (await quotesOf(q, provider, [asset], true)).get(quoteKey(asset.class, asset.symbol)) ?? null;
}

/** Close on `date`, or on the last trading day before it. Null when the history does not reach it or did not answer. */
export async function closeOn(q: Q, provider: MarketDataProvider, asset: QuotedAsset, date: IsoDate, today: IsoDate): Promise<{ date: IsoDate; price: number } | null> {
  const daysAgo = (Date.parse(today) - Date.parse(date)) / 86_400_000;
  const range: HistoryRange = daysAgo <= 25 ? "1m" : daysAgo <= 360 ? "1y" : daysAgo <= 1800 ? "5y" : "max";
  const points = (await historyOf(q, provider, asset, range))?.points ?? [];
  const found = points.findLast((p) => p.date <= date);
  return found ? { date: found.date, price: found.price } : null;
}

/** The Ibovespa over a range; null when the provider has no such series or did not answer. */
export async function ibovespaOf(q: Q, provider: MarketDataProvider, range: HistoryRange): Promise<History | null> {
  const load = provider.ibovespa?.bind(provider);
  if (!load) return null;
  const ttl = isIntraday(range) ? TTL.intraday : TTL.history;
  return (await stored(q, `history:ibovespa:${range}`, ttl, () => load(range)))?.data ?? null;
}

export type MarketPage = { assets: MarketAsset[]; total: number };

const coins = (): MarketAsset[] => LISTED_COINS.map((c) => ({ ...c, class: "crypto", price: null, change: null, sector: null }));

/**
 * The market to scroll through: B3 papers of a class, the most traded first, or the largest coins. Typed text filters it;
 * coins not in the list come from the search. Null = the provider did not answer.
 */
export async function browseAssets(q: Q, provider: MarketDataProvider, assetClass: QuotedClass, text: string, offset: number, limit: number): Promise<MarketPage | null> {
  const wanted = normalizeText(text.trim().slice(0, 40));
  let all: MarketAsset[];
  if (assetClass === "crypto") {
    const listed = coins().filter((c) => !wanted || c.symbol.toLowerCase().includes(wanted) || normalizeText(c.name).includes(wanted));
    const found = wanted ? ((await searchAssets(q, provider, "crypto", wanted)) ?? []) : [];
    all = [...listed, ...found.filter((f) => !listed.some((c) => c.symbol === f.symbol))];
  } else {
    const result = wanted ? await searchAssets(q, provider, assetClass, wanted, Infinity) : ((await b3List(q, provider))?.filter((a) => a.class === assetClass) ?? null);
    if (!result) return null;
    all = result;
  }
  return { assets: all.slice(offset, offset + limit), total: all.length };
}

/** The B3 list as stored, or fetched when there is none yet. */
export async function b3List(q: Q, provider: MarketDataProvider): Promise<MarketAsset[] | null> {
  return (await stored(q, B3_LIST_KEY, TTL.list, () => provider.listB3()))?.data ?? null;
}

/** What the stored B3 list says about each paper, without asking the provider. */
export async function storedB3(q: Q): Promise<Map<string, MarketAsset>> {
  const list = await readStored<MarketAsset[]>(q, B3_LIST_KEY, TTL.list, Date.now());
  return new Map((list?.data ?? []).map((a) => [a.symbol, a]));
}

/** The Banco Central gives at most ten years of a daily series at a time. */
const WINDOW_DAYS = 3600;
function windows(from: IsoDate, until: IsoDate): [IsoDate, IsoDate][] {
  const out: [IsoDate, IsoDate][] = [];
  for (let start = from; start <= until; start = addDays(start, WINDOW_DAYS)) {
    const end = addDays(start, WINDOW_DAYS - 1);
    out.push([start, end < until ? end : until]);
  }
  return out;
}

const ROWS_AT_ONCE = 200;

/** Brings each series up to `today`, going back to the date given. Published rates never change, so only what is missing is fetched. */
export async function refreshRates(user: Q, provider: MarketDataProvider, needed: Partial<Record<RateSeries, IsoDate>>, today: IsoDate) {
  const q = marketQ(user);
  await Promise.all(
    (Object.entries(needed) as [RateSeries, IsoDate][]).map(([series, since]) => {
      // The IPCA of a month is dated on its first day, and the poupança may start on the month before.
      const from = addDays(since, -31);
      return stored(q, `rates:${series}:${from}`, TTL.rates, async () => {
        const have = await q.get<{ first: IsoDate | null; last: IsoDate | null }>("SELECT min(date) AS first, max(date) AS last FROM market_rates WHERE series = ?", [series]);
        const missing = have?.first && have.last ? [...windows(from, addDays(have.first, -1)), ...windows(addDays(have.last, 1), today)] : windows(from, today);
        // All the answers first: a window that fails leaves no hole in the middle.
        const rates = (await Promise.all(missing.map(([start, end]) => provider.rates(series, start, end)))).flat();
        for (let i = 0; i < rates.length; i += ROWS_AT_ONCE) {
          const rows = rates.slice(i, i + ROWS_AT_ONCE);
          await q.run(`INSERT OR REPLACE INTO market_rates (series, date, value) VALUES ${rows.map(() => "(?, ?, ?)").join(", ")}`, rows.flatMap((r) => [series, r.date, r.value]));
        }
        return true;
      });
    }),
  );
}

export async function readRates(q: Q): Promise<Rates> {
  const rows = await marketQ(q).all<Rate & { series: RateSeries }>("SELECT series, date, value FROM market_rates ORDER BY date");
  const rates: Rates = { cdi: [], selic: [], ipca: [], savings: [] };
  for (const { series, date, value } of rows) rates[series].push({ date, value });
  return rates;
}
