import type { IsoDate } from "@/domain/dates";
import type { Periodicity } from "@/domain/schedule";
import type { Transaction } from "@/domain/types";
import { InputError } from "./mutations";
import type { Q } from "./sql";

// Reads and writes of the lançamento drawer and the bill screen, as plain functions over a query helper (testable in memory).

export type TransactionDetails = {
  transaction: Transaction;
  /** How often the series repeats (null outside a series). */
  periodicity: Periodicity | null;
  previous_id: number | null;
  next_id: number | null;
};

/** One lançamento with its place in its series, for the drawer's pager. */
export async function transactionDetails(q: Q, id: number): Promise<TransactionDetails | null> {
  const row = await q.get<Transaction & { periodicity: Periodicity | null }>(
    "SELECT t.*, (SELECT group_concat(tag_id) FROM transaction_tags tt WHERE tt.transaction_id = t.id) AS tag_ids FROM transactions t WHERE t.id = ?",
    [id],
  );
  if (!row) return null;
  if (!row.series_id) return { transaction: row, periodicity: null, previous_id: null, next_id: null };
  const ids = (await q.all<{ id: number }>("SELECT id FROM transactions WHERE series_id = ? ORDER BY coalesce(installment_number, 0), date, id", [row.series_id])).map((r) => r.id);
  const at = ids.indexOf(id);
  return { transaction: row, periodicity: row.periodicity, previous_id: ids[at - 1] ?? null, next_id: ids[at + 1] ?? null };
}

/** Copies one lançamento (same date, value, bill and tags) outside any series. Returns the new id. */
export async function duplicateTransaction(q: Q, id: number): Promise<number> {
  const row = await q.get<{ type: string; investment_move_id: number | null }>("SELECT type, investment_move_id FROM transactions WHERE id = ?", [id]);
  if (!row) throw new InputError("Lançamento não encontrado.");
  if (row.investment_move_id !== null) throw new InputError("Este lançamento veio de Investimentos. Registre um novo movimento por lá.");
  if (row.type === "invoice_payment") throw new InputError("Pagamentos de fatura não podem ser duplicados.");
  const { lastInsertRowid } = await q.run(
    `INSERT INTO transactions (type, description, amount_cents, date, purchase_date, paid, account_id, to_account_id, card_id, invoice_month, category_id, notes, budget_rule, budget_part_id)
     SELECT type, description, amount_cents, date, date, paid, account_id, to_account_id, card_id, invoice_month, category_id, notes, budget_rule, budget_part_id FROM transactions WHERE id = ?`,
    [id],
  );
  await q.run("INSERT INTO transaction_tags (transaction_id, tag_id) SELECT ?, tag_id FROM transaction_tags WHERE transaction_id = ?", [lastInsertRowid, id]);
  return lastInsertRowid;
}

export type InvoicePaymentPatch = { account_id: number; amount_cents: number; date: IsoDate };

/** Edits a bill payment. It stays on its card and bill: the generic update would move it to another bill when the date changes. */
export async function updateInvoicePayment(q: Q, id: number, patch: InvoicePaymentPatch) {
  if (!Number.isInteger(patch.amount_cents) || patch.amount_cents <= 0) throw new InputError("Informe o valor pago.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(patch.date)) throw new InputError("Data inválida.");
  const { changes } = await q.run("UPDATE transactions SET account_id = ?, amount_cents = ?, date = ?, purchase_date = ? WHERE id = ? AND type = 'invoice_payment'", [
    patch.account_id,
    -patch.amount_cents,
    patch.date,
    patch.date,
    id,
  ]);
  if (!changes) throw new InputError("Pagamento não encontrado.");
}
