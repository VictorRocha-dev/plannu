// A bank or card statement brought from a file (OFX or CSV), before it becomes lançamentos. Pure, no I/O.

import type { IsoDate } from "../dates";
import { cleanDescription, foldText, installmentOf, isCardPayment, stableHash, type Installment } from "./statement-text";

export const MAX_STATEMENT_BYTES = 5 * 1024 * 1024;
export const MAX_STATEMENT_ROWS = 5000;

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

/**
 * Keys of the lines. A FITID is used when it is unique in the file: some banks repeat it (or leave it out), and then the
 * line's hash with its occurrence index takes its place, so two equal coffees on the same day stay two rows.
 */
export function keyLines(lines: StatementLine[], options: { card: boolean }): StatementRow[] {
  const fitidCount = new Map<string, number>();
  for (const l of lines) if (l.fitid) fitidCount.set(l.fitid, (fitidCount.get(l.fitid) ?? 0) + 1);
  const seen = new Map<string, number>();
  return lines.map((l) => {
    const description = cleanDescription(l.description);
    let key: string;
    if (l.fitid && fitidCount.get(l.fitid) === 1) key = `f:${l.fitid.slice(0, 120)}`;
    else {
      const base = stableHash(`${l.date}|${l.amount_cents}|${foldText(description)}`);
      const n = seen.get(base) ?? 0;
      seen.set(base, n + 1);
      key = `h:${base}:${n}`;
    }
    return { ...l, description, import_key: key, installment: installmentOf(description), card_payment: options.card && isCardPayment(description, l.amount_cents) };
  });
}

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
