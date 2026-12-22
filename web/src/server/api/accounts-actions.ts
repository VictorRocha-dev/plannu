"use server";

import type { ActionResult } from "../actions";
import { apiWrite } from "./action";
import { archiveAccount, archiveCard, deleteAccount, saveAccount, saveCard, setAccountInTotal, type AccountInput, type CardInput } from "./accounts";

// Server actions of Contas and Cartões over the Spring API. Same names and answers as the ones in actions.ts, with string ids.

export async function saveAccountAction(input: AccountInput, id?: string): Promise<ActionResult<string>> {
  return apiWrite(() => saveAccount(input, id));
}
export async function setAccountInTotalAction(id: string, inTotal: boolean): Promise<ActionResult<void>> {
  return apiWrite(() => setAccountInTotal(id, inTotal));
}
export async function archiveAccountAction(id: string, archived: boolean): Promise<ActionResult<void>> {
  return apiWrite(() => archiveAccount(id, archived));
}
export async function deleteAccountAction(id: string): Promise<ActionResult<void>> {
  return apiWrite(() => deleteAccount(id));
}
export async function saveCardAction(input: CardInput, id?: string): Promise<ActionResult<string>> {
  return apiWrite(() => saveCard(input, id));
}
export async function archiveCardAction(id: string, archived: boolean): Promise<ActionResult<void>> {
  return apiWrite(() => archiveCard(id, archived));
}
