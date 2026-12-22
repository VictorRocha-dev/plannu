import type { IsoDate } from "@/domain/dates";
import { compareIds } from "@/domain/ids";
import type { Transaction } from "@/domain/types";

// Rules of the Lançamentos list, kept pure so the numbers can be tested.

/** The account whose statement is on screen: set when the origin filter holds exactly one account. */
export const accountInView = (origin: string[]): string | undefined => (origin.length === 1 && origin[0].startsWith("a") ? origin[0].slice(1) : undefined);

/**
 * Rows the list shows. Card purchases are listed one by one, so a bill payment would count the same money twice: it is left
 * out. It only appears when the filter holds accounts alone, where the list reads as a bank statement.
 */
export function listedTransactions(rows: Transaction[], origin: string[]): Transaction[] {
  const statement = origin.length > 0 && origin.every((o) => o.startsWith("a"));
  return statement ? rows : rows.filter((t) => t.type !== "invoice_payment");
}

/** Value shown on the row: a transfer has no sign, unless the list is the statement of the account it left. */
export const shownCents = (t: Transaction, account?: string) => (t.type === "transfer" && account !== undefined && account === t.account_id ? -t.amount_cents : t.amount_cents);

export type ListTotals = { income: number; expense: number; transfers: number; total: number };

/**
 * Totals bar. Every listed row counts by its sign, paid or not, on accounts and cards (balance adjustments included).
 * Transfers move money between own accounts and count zero, except in the statement of a single account.
 */
export function listTotals(rows: Transaction[], account?: string): ListTotals {
  const totals: ListTotals = { income: 0, expense: 0, transfers: 0, total: 0 };
  for (const t of rows) {
    if (t.type === "transfer") totals.transfers += account !== undefined ? shownCents(t, account) : 0;
    else if (t.amount_cents > 0) totals.income += t.amount_cents;
    else totals.expense += t.amount_cents;
  }
  totals.total = totals.income + totals.expense + totals.transfers;
  return totals;
}

/** Newest day first; inside a day, the order the rows were entered. */
export function groupByDate(rows: Transaction[]): [IsoDate, Transaction[]][] {
  const days = new Map<IsoDate, Transaction[]>();
  for (const t of [...rows].sort((a, b) => b.date.localeCompare(a.date) || compareIds(a.id, b.id))) {
    const day = days.get(t.date);
    if (day) day.push(t);
    else days.set(t.date, [t]);
  }
  return [...days.entries()];
}
