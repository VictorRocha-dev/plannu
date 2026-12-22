import "server-only";
import type { IsoDate } from "@/domain/dates";
import { ApiError, apiFetch } from "../api-client";
import { toMarketAsset, upper, type MarketAssetPayload } from "./investment-wire";
import type { History, HistoryRange, MarketAsset, MarketPage, QuoteAnswer, QuotedClass } from "./market-types";
import { query } from "./http";

// Prices and lists of the market over the Spring API, for the pages and the Route Handlers under /api/market. The API keeps
// the last answer of the providers: a provider that is down leaves the screens with what it had.

export type { History, HistoryRange, MarketAsset, MarketPage, Quote, QuoteAnswer, QuotedClass } from "./market-types";

export type QuotedAsset = { class: QuotedClass; symbol: string };

/** The API answers 503 when the provider is down and nothing is stored: for the screens that is "no answer", not a failure. */
async function orUnavailable<T>(read: Promise<T>): Promise<T | null> {
  try {
    return await read;
  } catch (error) {
    if (error instanceof ApiError && error.status === 503) return null;
    throw error;
  }
}

/** The code first, then the names that have the text; at most 20. Null = the provider did not answer. */
export async function searchAssets(assetClass: QuotedClass, text: string): Promise<MarketAsset[] | null> {
  const found = await orUnavailable(apiFetch<{ assets: MarketAssetPayload[] }>(`/market/search${query({ class: upper(assetClass), q: text })}`));
  return found && found.assets.map(toMarketAsset);
}

/** The market to scroll through, a page at a time. Null = the provider did not answer. */
export async function browseAssets(assetClass: QuotedClass, text: string, offset: number, limit: number): Promise<MarketPage | null> {
  const page = await orUnavailable(apiFetch<{ assets: MarketAssetPayload[]; total: number }>(`/market/list${query({ class: upper(assetClass), q: text, offset: String(offset), limit: String(limit) })}`));
  return page && { assets: page.assets.map(toMarketAsset), total: page.total };
}

/** Prices and dividends of one paper. Null = the provider did not answer. */
export async function historyOf(asset: QuotedAsset, range: HistoryRange): Promise<History | null> {
  return orUnavailable(apiFetch<History>(`/market/history${query({ class: upper(asset.class), symbol: asset.symbol, range })}`));
}

/** Last price of a paper or coin and, with `date`, its close on that day (or on the last trading day before). Null = no answer. */
export async function readQuote(asset: QuotedAsset, date?: IsoDate | null): Promise<QuoteAnswer | null> {
  return orUnavailable(apiFetch<QuoteAnswer>(`/market/quote${query({ class: upper(asset.class), symbol: asset.symbol, date: date ?? undefined })}`));
}

const B3_CLASSES: QuotedClass[] = ["stock", "fii", "etf", "bdr"];

/**
 * A paper of B3 by its code, whatever its class (the page checks it against the one in the address). Undefined when the list
 * does not have it or did not answer.
 */
export async function findB3Asset(symbol: string, assetClass: QuotedClass): Promise<MarketAsset | undefined> {
  const match = (assets: MarketAsset[] | null) => assets?.find((a) => a.symbol === symbol);
  const own = await searchAssets(assetClass, symbol).catch(() => null);
  const found = match(own);
  if (found) return found;
  const others = await Promise.all(B3_CLASSES.filter((c) => c !== assetClass).map((c) => searchAssets(c, symbol).catch(() => null)));
  return others.map(match).find(Boolean);
}
