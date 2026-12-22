"use server";

import type { ActionResult } from "../actions";
import { apiWrite } from "./action";
import { deleteReserve, markCelebrated, moveReserve, postReserveYield, saveReserve, saveReserveWithAccount, type MoveInput, type NewReserveAccount, type ReserveInput } from "./reserve";

// Server actions of the emergency reserve over the Spring API. Same names and answers as in actions.ts, with string ids.

export async function saveReserveAction(input: ReserveInput): Promise<ActionResult<void>> {
  return apiWrite(() => saveReserve(input));
}
/** Answers the id of the account created. */
export async function saveReserveWithAccountAction(input: ReserveInput, account: NewReserveAccount): Promise<ActionResult<string>> {
  return apiWrite(() => saveReserveWithAccount(input, account));
}
/** Answers the id of the transaction created. */
export async function moveReserveAction(input: MoveInput): Promise<ActionResult<string>> {
  return apiWrite(() => moveReserve(input));
}
export async function markCelebratedAction(cents: number): Promise<ActionResult<void>> {
  return apiWrite(() => markCelebrated(cents));
}
export async function postReserveYieldAction(args: { account_id: string; amount_cents: number }): Promise<ActionResult<void>> {
  return apiWrite(() => postReserveYield(args));
}
export async function deleteReserveAction(): Promise<ActionResult<void>> {
  return apiWrite(() => deleteReserve());
}
