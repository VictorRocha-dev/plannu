import type { IsoDate } from "@/domain/dates";
import type { AssetClass, FixedProduct, FixedTerms, IndexKind, Move, MoveKind } from "@/domain/investments";
import type { SeriesPoint } from "@/domain/portfolio";
import { flag } from "./http";
import type { MarketAsset, QuotedClass } from "./market-types";
import type { Schemas } from "./types";

// The Spring API's answers about investments (camelCase, UPPERCASE enums, booleans) and their mapping to the shapes the
// screens already use (snake_case, lowercase enums, 0/1 flags). Ids are the API's UUID strings.

type Terms = Schemas["TermsRequest"];

export const lower = <T extends string>(value: T) => value.toLowerCase() as Lowercase<T>;
export const upper = <T extends string>(value: T) => value.toUpperCase() as Uppercase<T>;

/** What the API sends of an investment account (InvestmentAccountResponse). */
export type InvestmentAccountPayload = {
  id: string;
  name: string;
  institution: string | null;
  color: string | null;
  balanceCents: number;
  includeInTotal: boolean;
  archived: boolean;
};

export type MovePayload = {
  id: string;
  kind: Uppercase<MoveKind>;
  date: IsoDate;
  quantity: number | null;
  amountCents: number;
  closes: boolean;
  costOutCents: number | null;
  otherAccount: string | null;
  gainCents: number | null;
};

export type HoldingPayload = {
  id: string;
  accountId: string | null;
  accountName: string | null;
  assetClass: Uppercase<AssetClass>;
  name: string;
  symbol: string | null;
  product: Uppercase<FixedProduct> | null;
  terms: { index: Uppercase<IndexKind>; rate: number; maturity: IsoDate | null } | null;
  quantity: number;
  averagePrice: number | null;
  price: number | null;
  previousPrice: number | null;
  priceState: "LIVE" | "OLD" | "NONE";
  priceAt: string | null;
  costCents: number;
  valueCents: number;
  resultCents: number;
  dayCents: number | null;
  dayRatio: number | null;
  sector: string | null;
  realizedCents: number;
  dividendsCents: number;
  closed: boolean;
  valuedOn: IsoDate | null;
  moves: MovePayload[];
};

export type PortfolioPayload = {
  accounts: InvestmentAccountPayload[];
  holdings: HoldingPayload[];
  valueCents: number;
  costCents: number;
  resultCents: number;
  dividendsCents: number;
  dividends12mCents: number;
  dayCents: number | null;
};

export type MarketAssetPayload = {
  symbol: string;
  name: string;
  assetClass: Uppercase<QuotedClass>;
  price: number | null;
  change: number | null;
  sector: string | null;
};

export type InvestmentAccount = {
  id: string;
  name: string;
  institution: string | null;
  color: string | null;
  balance_cents: number;
  include_in_total: number;
  archived: number;
};

export type InvestmentMove = Move & {
  id: string;
  /** Account on the other side of the money. */
  other_account: string | null;
  /** Sells only. */
  gain_cents: number | null;
};

/** "live": a recent price. "old": the last one known. "none": never had one, so it is shown by its cost. */
export type PriceState = "live" | "old" | "none";

export type Holding = {
  id: string;
  account_id: string | null;
  account_name: string | null;
  class: AssetClass;
  name: string;
  symbol: string | null;
  product: FixedProduct | null;
  terms: FixedTerms | null;
  quantity: number;
  /** In reais, per share or coin; null for the classes followed by value. */
  average_price: number | null;
  price: number | null;
  /** Close of the day before, in reais. */
  previous_price: number | null;
  price_state: PriceState;
  /** ISO date and time of the price. */
  price_at: string | null;
  cost_cents: number;
  value_cents: number;
  /** value - cost, before taxes. */
  result_cents: number;
  /** Since the day before; null when the class has no daily price. */
  day_cents: number | null;
  /** Change of the price since the day before, as a fraction. */
  day_ratio: number | null;
  /** Kind of business, from the market list; null when unknown. */
  sector: string | null;
  realized_cents: number;
  dividends_cents: number;
  closed: boolean;
  /** Day of the last value informed by hand. */
  valued_on: IsoDate | null;
  /** Newest first. */
  moves: InvestmentMove[];
};

export type Portfolio = {
  accounts: InvestmentAccount[];
  /** Open ones by value, then the closed ones. */
  holdings: Holding[];
  value_cents: number;
  cost_cents: number;
  result_cents: number;
  dividends_cents: number;
  /** Received in the last 12 months. */
  dividends_12m_cents: number;
  /** Null when no holding has a daily price. */
  day_cents: number | null;
};

export const toTerms = (terms: HoldingPayload["terms"]): FixedTerms | null => (terms ? { index: lower(terms.index), rate: terms.rate, maturity: terms.maturity } : null);

/** What the API takes of the yield of a fixed income investment. */
export const termsBody = (terms: FixedTerms | null | undefined): Terms | undefined => (terms ? { index: upper(terms.index), rate: terms.rate, maturity: terms.maturity } : undefined);

export function toMarketAsset(a: MarketAssetPayload): MarketAsset {
  return { symbol: a.symbol, name: a.name, class: lower(a.assetClass), price: a.price, change: a.change, sector: a.sector };
}

function toMove(m: MovePayload): InvestmentMove {
  return {
    kind: lower(m.kind),
    date: m.date,
    quantity: m.quantity,
    amount_cents: m.amountCents,
    closes: m.closes,
    cost_out_cents: m.costOutCents,
    id: m.id,
    other_account: m.otherAccount,
    gain_cents: m.gainCents,
  };
}

function toHolding(h: HoldingPayload): Holding {
  return {
    id: h.id,
    account_id: h.accountId,
    account_name: h.accountName,
    class: lower(h.assetClass),
    name: h.name,
    symbol: h.symbol,
    product: h.product && lower(h.product),
    terms: toTerms(h.terms),
    quantity: h.quantity,
    average_price: h.averagePrice,
    price: h.price,
    previous_price: h.previousPrice,
    price_state: lower(h.priceState),
    price_at: h.priceAt,
    cost_cents: h.costCents,
    value_cents: h.valueCents,
    result_cents: h.resultCents,
    day_cents: h.dayCents,
    day_ratio: h.dayRatio,
    sector: h.sector,
    realized_cents: h.realizedCents,
    dividends_cents: h.dividendsCents,
    closed: h.closed,
    valued_on: h.valuedOn,
    moves: h.moves.map(toMove),
  };
}

/** Null until there is an account or an investment (the API answers empty lists). */
export function toPortfolio(p: PortfolioPayload): Portfolio | null {
  if (!p.accounts.length && !p.holdings.length) return null;
  return {
    accounts: p.accounts.map((a) => ({
      id: a.id,
      name: a.name,
      institution: a.institution,
      color: a.color,
      balance_cents: a.balanceCents,
      include_in_total: flag(a.includeInTotal),
      archived: flag(a.archived),
    })),
    holdings: p.holdings.map(toHolding),
    value_cents: p.valueCents,
    cost_cents: p.costCents,
    result_cents: p.resultCents,
    dividends_cents: p.dividendsCents,
    dividends_12m_cents: p.dividends12mCents,
    day_cents: p.dayCents,
  };
}

export type EvolutionPayload = {
  points: { at: string; valueCents: number; costCents: number; flowCents: number }[];
  changeCents: number;
  changeRatio: number | null;
  partial: boolean;
  since: string | null;
  returns: (number | null)[];
  benchmarks: { cdi: (number | null)[]; ibovespa: (number | null)[] };
};

export type Evolution = {
  points: SeriesPoint[];
  /** What the investments earned in the range; money put in or taken out is left out. */
  change_cents: number;
  change_ratio: number | null;
  /** Some quoted investment had no history: it counts by its cost. */
  partial: boolean;
  /** First day of the line: later than the start of the range when the portfolio is younger than it. */
  since: string | null;
  /** For each point, what the investments had earned since the first one, as a fraction (as in `change_ratio`). */
  returns: (number | null)[];
  /** For each point, what R$ 1 at the first point would have become minus 1, in the CDI and in the Ibovespa. Null when unknown. */
  benchmarks: { cdi: (number | null)[]; ibovespa: (number | null)[] };
};

export function toEvolution(e: EvolutionPayload): Evolution {
  return {
    points: e.points.map((p) => ({ at: p.at, value_cents: p.valueCents, cost_cents: p.costCents, flow_cents: p.flowCents })),
    change_cents: e.changeCents,
    change_ratio: e.changeRatio,
    partial: e.partial,
    since: e.since,
    returns: e.returns,
    benchmarks: e.benchmarks,
  };
}
