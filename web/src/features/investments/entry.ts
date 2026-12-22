import type { IsoDate } from "@/domain/dates";
import { isQuoted, type AssetClass, type FixedProduct, type IndexKind } from "@/domain/investments";
import type { Account } from "@/domain/types";
import type { InvestmentInput, InvestmentMoveInput, MoneySide } from "@/server/api/investments";
import type { MarketAsset } from "@/server/api/market-types";
import { followTerms, PRODUCT_NAMES } from "./classes";
import { everydayAccount } from "./moves";

// One investment being typed: in the first steps, where several are kept before saving, and in "Novo investimento". Pure functions.

export type Entry = {
  /** Local key, so the list can edit and remove it before it is saved. */
  key: string;
  class: AssetClass;
  /** Quoted classes. */
  asset: MarketAsset | null;
  quantity: number | null;
  /** Paid for one, in reais (coins may cost less than a cent). */
  price: number | null;
  /** Classes followed by value: what was put in, in cents. */
  amount: number | null;
  date: IsoDate;
  product: FixedProduct;
  index: IndexKind;
  /** Share of the CDI or Selic, or rate a year. */
  rate: number | null;
  /** Empty = no end. */
  maturity: IsoDate | "";
  name: string;
  /** The person typed the name, so it no longer follows the product and the bank. */
  named: boolean;
};

/** Days before it have no rates to compare with (the server refuses them too). */
const FIRST_DATE = "1995-01-01";

let counter = 0;
const nextKey = () => `e${Date.now().toString(36)}${(counter++).toString(36)}`;

const TREASURY_NAMES: Record<IndexKind, string> = { selic: "Tesouro Selic", prefixed: "Tesouro Prefixado", ipca: "Tesouro IPCA+", cdi: "Tesouro Direto", savings: "Tesouro Direto" };

/** "CDB Nubank", "Tesouro Selic", "Caixinha Itaú". */
export function fixedName(product: FixedProduct, index: IndexKind, bank: string | null) {
  if (product === "treasury") return TREASURY_NAMES[index];
  const base = product === "other" ? "Renda fixa" : product === "box" ? "Caixinha" : PRODUCT_NAMES[product];
  return bank ? `${base} ${bank}` : base;
}

/** A blank one of a kind. `bank` names the fixed ones until the person types a name. */
export function newEntry(assetClass: AssetClass, today: IsoDate, bank: string | null, patch: Partial<Entry> = {}): Entry {
  const blank: Entry = { key: nextKey(), class: assetClass, asset: null, quantity: null, price: null, amount: null, date: today, product: "cdb", index: "cdi", rate: 1, maturity: "", name: "", named: false };
  return patchEntry(blank, patch, bank);
}

/** The entry after a change. Every change goes through here, so what depends on it follows. */
export function patchEntry(entry: Entry, patch: Partial<Entry>, bank: string | null): Entry {
  const next: Entry = { ...entry, ...patch, ...followTerms(entry, patch) };
  if (next.class === "fixed" && !next.named) next.name = fixedName(next.product, next.index, bank);
  return next;
}

/** Total put in, in cents. */
export function entryTotal(e: Pick<Entry, "class" | "quantity" | "price" | "amount">): number {
  if (isQuoted(e.class)) return e.quantity && e.price ? Math.round(e.quantity * e.price * 100) : 0;
  return e.amount ?? 0;
}

/** What the lists call it: the code of a quoted one, the name of the others. */
export const entryTitle = (e: Entry) => (isQuoted(e.class) ? (e.asset?.symbol ?? "") : e.name.trim());

/** Why the date cannot be used, in words; null when it can. */
export function dateProblem(e: Pick<Entry, "class" | "date" | "maturity">, today: IsoDate): string | null {
  if (!e.date) return "Informe a data.";
  if (e.date > today) return "Escolha uma data até hoje.";
  if (e.date < FIRST_DATE) return "Escolha uma data a partir de 1995.";
  if (e.class === "fixed" && e.maturity && e.maturity <= e.date) return "O vencimento precisa ser depois dessa data.";
  return null;
}

/** Everything needed to save it is there. */
export function entryReady(e: Entry, today: IsoDate): boolean {
  if (dateProblem(e, today) || entryTotal(e) <= 0) return false;
  if (isQuoted(e.class)) return e.asset !== null && (e.quantity ?? 0) > 0;
  if (!e.name.trim()) return false;
  return e.class !== "fixed" || e.index === "savings" || (e.rate ?? 0) > 0;
}

export function entryInput(e: Entry, accountId: string): InvestmentInput {
  const quoted = isQuoted(e.class);
  const fixed = e.class === "fixed";
  return {
    account_id: accountId,
    class: e.class,
    name: quoted ? (e.asset?.name ?? e.asset?.symbol ?? "") : e.name.trim(),
    symbol: quoted ? (e.asset?.symbol ?? null) : null,
    product: fixed ? e.product : null,
    terms: fixed ? { index: e.index, rate: e.index === "savings" ? 0 : (e.rate ?? 0), maturity: e.maturity || null } : null,
  };
}

export function entryMove(e: Entry, side: MoneySide): InvestmentMoveInput {
  return { kind: "buy", date: e.date, quantity: isQuoted(e.class) ? e.quantity : null, amount_cents: entryTotal(e), side };
}

/**
 * Where the money of a new investment comes from, until the person picks: an older date was invested before the app; money
 * the account already has stays there; otherwise it leaves the everyday account.
 */
export function suggestedSide({ date, today, total, spare, accounts, accountId }: { date: IsoDate; today: IsoDate; total: number; spare: number; accounts: Account[]; accountId: string }): MoneySide {
  if (date < today) return { type: "before" };
  if (spare > 0 && spare >= total) return { type: "here" };
  const everyday = everydayAccount(accounts.filter((a) => a.id !== accountId));
  return everyday ? { type: "account", id: everyday.id } : { type: "before" };
}
