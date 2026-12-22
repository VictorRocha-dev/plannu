"use server";

import type { ActionResult } from "../actions";
import { apiWrite } from "./action";
import { addMove, createInvestment, createInvestmentAccount, deleteInvestment, deleteMove, saveInvestmentAccounts, updateInvestment, type InvestmentInput, type InvestmentMoveInput, type NewInvestmentAccount } from "./investments";

// Server actions of Investimentos over the Spring API. Same names and answers as the ones in actions.ts, with string ids.

export async function saveInvestmentAccountsAction(ids: string[]): Promise<ActionResult<void>> {
  return apiWrite(() => saveInvestmentAccounts(ids));
}
export async function createInvestmentAccountAction(account: NewInvestmentAccount): Promise<ActionResult<string>> {
  return apiWrite(() => createInvestmentAccount(account));
}
export async function createInvestmentAction(input: InvestmentInput, first: InvestmentMoveInput): Promise<ActionResult<string>> {
  return apiWrite(() => createInvestment(input, first));
}
export async function updateInvestmentAction(id: string, input: Pick<InvestmentInput, "name" | "product" | "terms">): Promise<ActionResult<void>> {
  return apiWrite(() => updateInvestment(id, input));
}
export async function addInvestmentMoveAction(id: string, input: InvestmentMoveInput): Promise<ActionResult<string>> {
  return apiWrite(() => addMove(id, input));
}
export async function deleteInvestmentMoveAction(moveId: string): Promise<ActionResult<void>> {
  return apiWrite(() => deleteMove(moveId));
}
export async function deleteInvestmentAction(id: string): Promise<ActionResult<void>> {
  return apiWrite(() => deleteInvestment(id));
}
