import "server-only";
import { after } from "next/server";
import type { IsoDate } from "@/domain/dates";
import { isQuoted, type AssetClass, type FixedProduct, type FixedTerms, type MoveKind } from "@/domain/investments";
import { apiFetch } from "../api-client";
import { termsBody, toEvolution, toPortfolio, upper, type Evolution, type EvolutionPayload, type InvestmentAccountPayload, type Portfolio, type PortfolioPayload } from "./investment-wire";
import type { HistoryRange } from "./market-types";
import { query, segment } from "./http";
import type { Schemas } from "./types";

// Investments over the Spring API, in the shape the screens already use. The API applies the rules (the money of a buy,
// the gain of a sell, what each holding is worth); here there is only the mapping.

export type { Evolution, Holding, InvestmentAccount, InvestmentMove, Portfolio, PriceState } from "./investment-wire";

export type NewInvestmentAccount = { name: string; institution: string | null; color: string | null };

export type InvestmentInput = {
  account_id: string;
  class: AssetClass;
  name: string;
  /** Quoted classes only. */
  symbol: string | null;
  /** Renda fixa only. */
  product: FixedProduct | null;
  terms: FixedTerms | null;
};

/**
 * The other side of the money. "account": a transfer with that account. "here": it stays in the investment account, so no transfer.
 * "before": invested before Plannu, so the account grows by what it cost (buys only).
 */
export type MoneySide = { type: "account"; id: string } | { type: "here" } | { type: "before" };

export type InvestmentMoveInput = {
  kind: MoveKind;
  date: IsoDate;
  /** Quoted classes, on buys and sells. */
  quantity: number | null;
  /** Total, positive. */
  amount_cents: number;
  /** Sell everything that is left. */
  closes?: boolean;
  /** Not used by `value`. */
  side: MoneySide;
};

/** How long a page waits for new prices before showing the ones it has. */
const PATIENCE = 2500;

const waited = (ms: number) => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const done = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), ms);
  });
  return { done, cancel: () => clearTimeout(timer) };
};

/**
 * The portfolio for a page; null until there is an account or an investment. With `wait` it gives the market a moment;
 * without, the prices already stored are shown and new ones are fetched without holding the page.
 */
export async function loadPortfolio({ wait }: { wait: boolean }): Promise<Portfolio | null> {
  if (!wait) {
    const portfolio = toPortfolio(await apiFetch<PortfolioPayload>("/investments"));
    if (portfolio) {
      // Started here, not inside after(): the session is read from the request headers, which after() cannot reach.
      const refreshing = apiFetch(`/investments${query({ refresh: true })}`).catch((err: unknown) => console.warn("Market refresh failed", err));
      after(() => refreshing);
    }
    return portfolio;
  }
  const running = apiFetch<PortfolioPayload>(`/investments${query({ refresh: true })}`);
  // Let the refresh finish after the page is sent, whatever happens to the wait.
  after(() => running.catch(() => undefined));
  const patience = waited(PATIENCE);
  const refreshed = await Promise.race([running.catch(() => null), patience.done]);
  patience.cancel();
  return toPortfolio(refreshed ?? (await apiFetch<PortfolioPayload>("/investments")));
}

/** What the portfolio was worth over a range. Null while there is nothing invested. */
export async function readEvolution(range: HistoryRange): Promise<Evolution | null> {
  const payload = await apiFetch<EvolutionPayload | undefined>(`/investments/evolution${query({ range })}`);
  return payload ? toEvolution(payload) : null;
}

/** Replaces the accounts that hold investments. */
export async function saveInvestmentAccounts(ids: string[]): Promise<void> {
  await apiFetch("/investments/accounts", { method: "PUT", json: { accountIds: [...new Set(ids)] } satisfies Partial<Schemas["InvestmentAccountsRequest"]> });
}

/** Opens an account for investments, out of the Saldo Geral, next to the ones already there. Returns its id. */
export async function createInvestmentAccount(account: NewInvestmentAccount): Promise<string> {
  const body = { name: account.name, institution: account.institution ?? undefined, color: account.color ?? undefined } satisfies Partial<Schemas["NewInvestmentAccountRequest"]>;
  const created = await apiFetch<InvestmentAccountPayload>("/investments/accounts", { method: "POST", json: body });
  return created.id;
}

function moveBody(input: InvestmentMoveInput) {
  return {
    kind: upper(input.kind),
    date: input.date,
    quantity: input.quantity,
    amountCents: input.amount_cents,
    closes: input.kind === "sell" ? Boolean(input.closes) : undefined,
    side: input.side.type === "account" ? { type: "ACCOUNT" as const, accountId: input.side.id } : { type: upper(input.side.type) },
  } satisfies Partial<Schemas["InvestmentMoveRequest"]>;
}

/** Adds an investment with its first buy. A paper already held in the same account gets one more buy instead of a second line. Returns its id. */
export async function createInvestment(input: InvestmentInput, first: InvestmentMoveInput): Promise<string> {
  const fixed = input.class === "fixed";
  const body = {
    accountId: input.account_id,
    assetClass: upper(input.class),
    name: input.name.trim(),
    symbol: isQuoted(input.class) ? input.symbol : null,
    product: fixed && input.product ? upper(input.product) : null,
    terms: fixed ? termsBody(input.terms) : undefined,
    first: moveBody(first),
  } satisfies Partial<Schemas["InvestmentRequest"]>;
  const created = await apiFetch<Schemas["CreatedResponse"]>("/investments", { method: "POST", json: body });
  return created.id;
}

/** Name, kind and yield. The class, the symbol and the account stay. */
export async function updateInvestment(id: string, input: Pick<InvestmentInput, "name" | "product" | "terms">): Promise<void> {
  const body = { name: input.name.trim(), product: input.product ? upper(input.product) : null, terms: termsBody(input.terms) } satisfies Partial<Schemas["InvestmentEditRequest"]>;
  await apiFetch(`/investments/${segment(id)}`, { method: "PATCH", json: body });
}

/** A buy, a sell, a provento or the value of an investment. Returns the id of the move. */
export async function addMove(investmentId: string, input: InvestmentMoveInput): Promise<string> {
  const created = await apiFetch<Schemas["CreatedResponse"]>(`/investments/${segment(investmentId)}/moves`, { method: "POST", json: moveBody(input) });
  return created.id;
}

/** Undoes a move and its lançamentos. */
export async function deleteMove(moveId: string): Promise<void> {
  await apiFetch(`/investments/moves/${segment(moveId)}`, { method: "DELETE" });
}

/** Removes the investment, its moves and the lançamentos they made, so the accounts go back to what they were. */
export async function deleteInvestment(id: string): Promise<void> {
  await apiFetch(`/investments/${segment(id)}`, { method: "DELETE" });
}
