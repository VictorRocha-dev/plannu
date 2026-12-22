// A bank or card statement brought from a file (OFX or CSV), before it becomes lançamentos. Pure, no I/O.

import type { IsoDate } from "../dates";
import { foldText, type Installment } from "./statement-text";

export const MAX_STATEMENT_BYTES = 5 * 1024 * 1024;
export type StatementSource = "ofx" | "csv";

/** One line of the file, as read. */
export type StatementLine = {
  /** Position in the file (1-based), to point at a line in messages. */
  line: number;
  date: IsoDate;
  description: string;
  /** Signed: expenses negative. */
  amount_cents: number;
  /** OFX transaction id, when the bank gives one. */
  fitid: string | null;
};

/** A line with what identifies it and what the app can tell about it. */
export type StatementRow = StatementLine & {
  /** Same file twice gives the same keys: the FITID, or a hash of date + amount + description and its occurrence. */
  import_key: string;
  installment: Installment | null;
  /** "PAGAMENTO RECEBIDO" on a card: the bill payment, which the app records from the account. */
  card_payment: boolean;
};

/** Balance lines some banks put among the transactions ("SALDO ANTERIOR", "Saldo do dia") and zero amounts are not lançamentos. */
export const isBalanceLine = (description: string, amountCents: number) => amountCents === 0 || /^s ?a ?l ?d ?o\b/.test(foldText(description));

export type StatementTotals = { count: number; income_cents: number; expense_cents: number };

/** "entradas R$ x · saídas R$ y" of the rows that will be imported. */
export function statementTotals(rows: { amount_cents: number }[]): StatementTotals {
  let income = 0;
  let expense = 0;
  for (const r of rows) {
    if (r.amount_cents > 0) income += r.amount_cents;
    else expense += r.amount_cents;
  }
  return { count: rows.length, income_cents: income, expense_cents: expense };
}
