import type { IsoDate } from "@/domain/dates";
import type { AssetClass, Rate } from "@/domain/investments";

export type QuotedClass = Exclude<AssetClass, "fixed" | "fund">;

export type MarketAsset = {
  symbol: string;
  name: string;
  class: QuotedClass;
  /** Last price in reais, when the list has it. */
  price: number | null;
  /** Change of the day as a fraction (-0.006 = -0,6%), when the list has it. */
  change: number | null;
  /** Kind of business, in Portuguese, when the list has it. */
  sector: string | null;
};

export type Quote = {
  /** In reais. */
  price: number;
  /** Price of the day before, in reais. */
  previous: number | null;
  /** When the market gave it, ISO date and time. */
  at: string;
};

export const HISTORY_RANGES = ["1d", "1w", "1m", "3m", "6m", "1y", "5y", "max"] as const;
export type HistoryRange = (typeof HISTORY_RANGES)[number];
/** Ranges whose points are moments of the day, not days. */
export const isIntraday = (range: HistoryRange) => range === "1d" || range === "1w";

export type History = {
  /** `date` is a day, or an ISO moment on the intraday ranges. */
  points: { date: string; price: number }[];
  /** Paid by each share or quota, newest first. */
  dividends: { date: IsoDate; amount: number }[];
};

/** Series of the Banco Central. */
export type RateSeries = "cdi" | "selic" | "ipca" | "savings";

/** Where prices come from. Every call may throw; the store around it keeps the last answer. */
export interface MarketDataProvider {
  listB3(): Promise<MarketAsset[]>;
  searchCrypto(text: string): Promise<MarketAsset[]>;
  quote(assetClass: QuotedClass, symbol: string): Promise<Quote>;
  history(assetClass: QuotedClass, symbol: string, range: HistoryRange): Promise<History>;
  rates(series: RateSeries, from: IsoDate, until: IsoDate): Promise<Rate[]>;
  /** Points of the Ibovespa, to compare a portfolio with the market. */
  ibovespa?(range: HistoryRange): Promise<History>;
}
