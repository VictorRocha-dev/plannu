"use server";

import { z } from "zod";
import { firstDay, lastDay, type YearMonth } from "@/domain/dates";
import type { Transaction } from "@/domain/types";
import { guarded, readAction, writeAction } from "./action-guard";
import type { ActionResult } from "./actions";
import { reportTransactions } from "./repo";
import * as t from "./transactions-repo";
import * as v from "./validation";

/** Read for the drawer (no revalidation): null when the lançamento no longer exists. */
export async function transactionDetailsAction(id: number): Promise<ActionResult<t.TransactionDetails | null>> {
  return readAction((q) => t.transactionDetails(q, v.check(v.id, id)), "Não foi possível carregar o lançamento.");
}

const categoryIds = z.array(v.id.nullable()).min(1).max(500);

/**
 * Read for the home's "Maiores gastos" sheet (no revalidation): the month's expenses in these categories, card purchases
 * by purchase date, the basis of the widget's totals. `null` stands for "Sem categoria".
 */
export async function categoryExpensesAction(month: YearMonth, ids: (number | null)[]): Promise<ActionResult<Transaction[]>> {
  return guarded(() => {
    const m = v.check(v.yearMonth, month);
    return reportTransactions({ start: firstDay(m), end: lastDay(m), kind: "expense", basis: "purchase", categoryIds: v.check(categoryIds, ids) });
  }, "Não foi possível carregar os lançamentos.");
}

export async function duplicateTransactionAction(id: number) {
  return writeAction((q) => t.duplicateTransaction(q, v.check(v.id, id)));
}

export async function updateInvoicePaymentAction(id: number, patch: t.InvoicePaymentPatch) {
  return writeAction((q) => t.updateInvoicePayment(q, v.check(v.id, id), v.check(v.invoicePaymentPatch, patch)));
}
