"use server";

import type { YearMonth } from "@/domain/dates";
import type { Transaction } from "@/domain/types";
import { apiRead, type ActionResult } from "./action";
import { categoryExpenses } from "./overview";

// Server actions of the home's reports over the Spring API.

/**
 * Read for the home's "Maiores gastos" sheet (no revalidation): the month's expenses in these categories, card purchases
 * by purchase date. `null` stands for "Sem categoria". Same name and answer as in transactions-actions.ts, with string ids.
 */
export async function categoryExpensesAction(month: YearMonth, ids: (string | null)[]): Promise<ActionResult<Transaction[]>> {
  return apiRead(() => (ids.length ? categoryExpenses(month, ids) : Promise.resolve([])), "Não foi possível carregar os lançamentos.");
}
