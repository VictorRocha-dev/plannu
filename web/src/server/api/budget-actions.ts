"use server";

import type { YearMonth } from "@/domain/dates";
import { apiWrite, type ActionResult } from "./action";
import type { MonthValues } from "@/domain/budget";
import { deleteBudget, saveBudget, saveBudgetMonth, type BudgetInput } from "./budget";

// Server actions of the budget over the Spring API. Same names and answers as in actions.ts, with string ids.

export async function saveBudgetAction(input: BudgetInput): Promise<ActionResult<void>> {
  return apiWrite(() => saveBudget(input));
}
export async function saveBudgetMonthAction(month: YearMonth, values: MonthValues | null): Promise<ActionResult<void>> {
  return apiWrite(() => saveBudgetMonth(month, values));
}
export async function deleteBudgetAction(): Promise<ActionResult<void>> {
  return apiWrite(() => deleteBudget());
}
