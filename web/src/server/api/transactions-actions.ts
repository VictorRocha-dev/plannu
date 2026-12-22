"use server";

import type { IsoDate, YearMonth } from "@/domain/dates";
import type { Transaction } from "@/domain/types";
import type { ActionResult } from "../actions";
import { apiRead, apiWrite } from "./action";
import * as t from "./transactions";
import type { WithApiIds } from "./types";

// Server actions of the lançamentos over the Spring API. Same names and answers as the ones in actions.ts and
// transactions-actions.ts, with string ids. The rules (scopes, transfers, budget place, limits) are the API's.

/** Read for the drawer (no revalidation): null when the lançamento no longer exists. */
export async function transactionDetailsAction(id: string): Promise<ActionResult<t.TransactionDetails | null>> {
  return apiRead(() => t.transactionDetails(id), "Não foi possível carregar o lançamento.");
}

/**
 * Read for the home's "Maiores gastos" sheet (no revalidation): the month's expenses in these categories, card purchases
 * by purchase date. `null` stands for "Sem categoria".
 */
export async function categoryExpensesAction(month: YearMonth, ids: (string | null)[]): Promise<ActionResult<WithApiIds<Transaction>[]>> {
  return apiRead(() => t.categoryExpenses(month, ids), "Não foi possível carregar os lançamentos.");
}

export async function createTransactionAction(input: t.TransactionInput): Promise<ActionResult<string[]>> {
  return apiWrite(() => t.createTransaction(input));
}
export async function updateTransactionAction(id: string, patch: t.TransactionPatch, scope: t.Scope): Promise<ActionResult<number>> {
  return apiWrite(() => t.updateTransaction(id, patch, scope));
}
export async function deleteTransactionAction(id: string, scope: t.Scope): Promise<ActionResult<void>> {
  return apiWrite(() => t.deleteTransaction(id, scope));
}
export async function setPaidAction(id: string, paid: boolean): Promise<ActionResult<void>> {
  return apiWrite(() => t.setPaid(id, paid));
}
export async function adjustBalanceAction(args: { account_id: string; target_cents: number; date: IsoDate; description?: string }): Promise<ActionResult<number>> {
  return apiWrite(() => t.adjustBalance(args));
}
export async function bulkTransactionsAction(ids: string[], op: t.BulkOp): Promise<ActionResult<number>> {
  return apiWrite(() => t.bulkTransactions(ids, op));
}
export async function duplicateTransactionAction(id: string): Promise<ActionResult<string>> {
  return apiWrite(() => t.duplicateTransaction(id));
}
export async function updateInvoicePaymentAction(id: string, patch: t.InvoicePaymentPatch): Promise<ActionResult<void>> {
  return apiWrite(() => t.updateInvoicePayment(id, patch));
}
