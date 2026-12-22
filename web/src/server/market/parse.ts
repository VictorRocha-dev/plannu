import type { IsoDate } from "@/domain/dates";
import type { Rate } from "@/domain/investments";
import type { History, MarketAsset, Quote } from "./types";

// Answers of the providers, read defensively: none of them promises a format.

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json => typeof v === "object" && v !== null;
const list = (v: unknown): Json[] => (Array.isArray(v) ? v.filter(isObject) : []);
const price = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null);

const B3_CLASS: Record<string, MarketAsset["class"]> = { stock: "stock", unit: "stock", fii: "fii", "fi-agro": "fii", "fi-infra": "fii", fip: "fii", fidc: "fii", etf: "etf", bdr: "bdr" };

/** The legal words of a fund say nothing about which fund it is. */
const tidyName = (name: string) =>
  name
    .replace(/\s*-?\s*(DE )?RESPONSABILIDADE LIMITADA/gi, "")
    .replace(/\s*-?\s*FUNDOS? DE INVESTIMENTOS? IMOBILI[ÁA]RIOS?/gi, "")
    .replace(/\s+/g, " ")
    .trim();

export function parseB3Page(body: unknown): { assets: MarketAsset[]; pages: number } {
  if (!isObject(body) || !Array.isArray(body.stocks)) throw new Error("Unexpected brapi answer");
  const assets = list(body.stocks).flatMap((s): MarketAsset[] => {
    const symbol = typeof s.stock === "string" ? s.stock.toUpperCase() : "";
    const assetClass = B3_CLASS[String(s.subType)] ?? (s.type === "fund" ? "fii" : undefined);
    // The fractional market (PETR4F) is the same paper.
    if (!/^[A-Z0-9]{4}\d{1,2}$/.test(symbol) || !assetClass) return [];
    const change = typeof s.change === "number" && Number.isFinite(s.change) ? s.change / 100 : null;
    const sector = typeof s.subsector === "string" && s.subsector.trim() ? s.subsector.trim() : null;
    return [{ symbol, name: (typeof s.name === "string" && tidyName(s.name)) || symbol, class: assetClass, price: price(s.close), change, sector }];
  });
  return { assets, pages: typeof body.totalPages === "number" ? body.totalPages : 1 };
}

export function parseCryptoSearch(body: unknown): MarketAsset[] {
  if (!isObject(body)) throw new Error("Unexpected Yahoo answer");
  return list(body.quotes).flatMap((r): MarketAsset[] => {
    const match = r.quoteType === "CRYPTOCURRENCY" && typeof r.symbol === "string" ? /^([A-Z0-9]{1,15})-USD$/.exec(r.symbol) : null;
    if (!match) return [];
    const name = typeof r.longname === "string" ? r.longname : typeof r.shortname === "string" ? r.shortname : match[1];
    return [{ symbol: match[1], name: name.replace(/ USD$/, ""), class: "crypto", price: null, change: null, sector: null }];
  });
}

function chartResult(body: unknown): Json {
  const result = isObject(body) && isObject(body.chart) ? list(body.chart.result)[0] : undefined;
  if (!result) throw new Error("Unexpected Yahoo answer");
  return result;
}

const brDay = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" });

/** `fx` turns the currency of the quote into reais. */
export function parseQuote(body: unknown, fx = 1): Quote {
  const { meta } = chartResult(body);
  const now = isObject(meta) ? price(meta.regularMarketPrice) : null;
  if (!isObject(meta) || now === null) throw new Error("No price in the Yahoo answer");
  const before = price(meta.chartPreviousClose) ?? price(meta.previousClose);
  const at = typeof meta.regularMarketTime === "number" ? new Date(meta.regularMarketTime * 1000) : new Date();
  return { price: now * fx, previous: before === null ? null : before * fx, at: at.toISOString() };
}

/**
 * Days with no close are skipped. `utc` for markets that never close, whose days turn at midnight UTC.
 * `intraday` keeps every moment, as an ISO date and time, instead of one close a day.
 */
export function parseHistory(body: unknown, utc = false, intraday = false): History {
  const result = chartResult(body);
  const day = (seconds: number): string =>
    intraday ? new Date(seconds * 1000).toISOString() : utc ? new Date(seconds * 1000).toISOString().slice(0, 10) : brDay.format(new Date(seconds * 1000));
  const stamps: unknown[] = Array.isArray(result.timestamp) ? result.timestamp : [];
  const closes = isObject(result.indicators) ? list(result.indicators.quote)[0]?.close : undefined;
  const byDay = new Map<IsoDate, number>();
  stamps.forEach((t, i) => {
    const value = Array.isArray(closes) ? price(closes[i]) : null;
    if (typeof t === "number" && value !== null) byDay.set(day(t), value);
  });
  const events = isObject(result.events) && isObject(result.events.dividends) ? list(Object.values(result.events.dividends)) : [];
  return {
    points: [...byDay].map(([date, value]) => ({ date, price: value })),
    dividends: events
      .flatMap((d) => {
        const amount = price(d.amount);
        return typeof d.date === "number" && amount !== null ? [{ date: brDay.format(new Date(d.date * 1000)) as IsoDate, amount }] : [];
      })
      .sort((a, b) => b.date.localeCompare(a.date)),
  };
}

/** "dd/mm/aaaa" and a percentage as text, with a point. */
export function parseRates(body: unknown): Rate[] {
  if (!Array.isArray(body)) throw new Error("Unexpected Banco Central answer");
  return list(body).flatMap((r) => {
    const match = typeof r.data === "string" ? /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(r.data) : null;
    const value = typeof r.valor === "string" && r.valor.trim() !== "" ? Number(r.valor) : NaN;
    return match && Number.isFinite(value) ? [{ date: `${match[3]}-${match[2]}-${match[1]}`, value: value / 100 }] : [];
  });
}
