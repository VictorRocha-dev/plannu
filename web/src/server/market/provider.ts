import "server-only";
import { brDate, type IsoDate } from "@/domain/dates";
import { parseB3Page, parseCryptoSearch, parseHistory, parseQuote, parseRates } from "./parse";
import { isIntraday, type HistoryRange, type MarketDataProvider, type QuotedClass, type RateSeries } from "./types";

// Public addresses with no key. Yahoo's are not an official product: see docs/ROADMAP.md before a public launch.

const TIMEOUT = 6000;
const SERIES: Record<RateSeries, number> = { cdi: 12, selic: 11, ipca: 433, savings: 195 };
const RANGE: Record<HistoryRange, string> = {
  "1d": "range=1d&interval=5m",
  "1w": "range=5d&interval=30m",
  "1m": "range=1mo&interval=1d",
  "3m": "range=3mo&interval=1d",
  "6m": "range=6mo&interval=1d",
  "1y": "range=1y&interval=1d",
  "5y": "range=5y&interval=1wk",
  max: "range=max&interval=1mo",
};
const TODAY = "range=1d&interval=1d";
const DOLLAR = "USDBRL=X";
const MAX_PAGES = 10;

async function getJson(url: string): Promise<unknown> {
  // Yahoo refuses requests with no browser name.
  const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(TIMEOUT), headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" } });
  if (!res.ok) throw new Error(`${new URL(url).host} answered ${res.status}`);
  return res.json();
}

const yahooSymbol = (assetClass: QuotedClass, symbol: string) => (assetClass === "crypto" ? `${symbol}-USD` : `${symbol}.SA`);
const chart = (symbol: string, query: string) => getJson(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?${query}`);

export const provider: MarketDataProvider = {
  async listB3() {
    const page = (n: number) => getJson(`https://brapi.dev/api/quote/list?limit=2000&page=${n}`).then(parseB3Page);
    const first = await page(1);
    const rest = await Promise.all(Array.from({ length: Math.min(first.pages, MAX_PAGES) - 1 }, (_, i) => page(i + 2)));
    return [first, ...rest].flatMap((p) => p.assets);
  },

  async searchCrypto(text) {
    return parseCryptoSearch(await getJson(`https://query2.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(text)}&quotesCount=10&newsCount=0`));
  },

  async quote(assetClass, symbol) {
    const [body, dollar] = await Promise.all([chart(yahooSymbol(assetClass, symbol), TODAY), assetClass === "crypto" ? chart(DOLLAR, TODAY) : null]);
    return parseQuote(body, dollar ? parseQuote(dollar).price : 1);
  },

  async ibovespa(range) {
    return parseHistory(await chart("^BVSP", RANGE[range]), false, isIntraday(range));
  },

  async history(assetClass, symbol, range) {
    const [body, dollar] = await Promise.all([chart(yahooSymbol(assetClass, symbol), `${RANGE[range]}&events=div`), assetClass === "crypto" ? chart(DOLLAR, RANGE[range]) : null]);
    const intraday = isIntraday(range);
    const history = parseHistory(body, assetClass === "crypto", intraday);
    if (!dollar) return history;
    // Each point takes the dollar of that moment, or of the last one before it.
    const rates = parseHistory(dollar, false, intraday).points;
    const points = history.points.flatMap((p) => {
      const fx = rates.findLast((r) => r.date <= p.date) ?? rates[0];
      return fx ? [{ date: p.date, price: p.price * fx.price }] : [];
    });
    return { points, dividends: [] };
  },

  async rates(series: RateSeries, from: IsoDate, until: IsoDate) {
    const url = `https://api.bcb.gov.br/dados/serie/bcdata.sgs.${SERIES[series]}/dados?formato=json&dataInicial=${brDate(from)}&dataFinal=${brDate(until)}`;
    const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(TIMEOUT * 2) });
    // Nothing published in the period.
    if (res.status === 404) return [];
    if (!res.ok) throw new Error(`Banco Central answered ${res.status}`);
    return parseRates(await res.json());
  },
};
