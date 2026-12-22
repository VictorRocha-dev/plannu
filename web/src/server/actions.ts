"use server";

import type { MonthValues } from "@/domain/budget";
import type { IsoDate, YearMonth } from "@/domain/dates";
import { writeAction as run } from "./action-guard";
import * as b from "./budget";
import * as i from "./investments";
import * as m from "./mutations";
import * as w from "./watchlist";
import * as r from "./reserve";
import * as v from "./validation";

// Server actions called by the client forms. Every one checks the user (action-guard.ts), validates its input and answers
// { error } instead of throwing.

export type ActionResult<T = null> = { ok: true; data: T } | { ok: false; error: string };

export async function createTransactionAction(input: m.TransactionInput) {
  return run((q) => m.createTransaction(q, v.check(v.transactionInput, input)));
}
export async function updateTransactionAction(id: number, patch: m.TransactionPatch, scope: m.Scope) {
  return run((q) => m.updateTransaction(q, v.check(v.id, id), v.check(v.transactionPatch, patch), v.check(v.scope, scope)));
}
export async function deleteTransactionAction(id: number, scope: m.Scope) {
  return run((q) => m.deleteTransaction(q, v.check(v.id, id), v.check(v.scope, scope)));
}
export async function setPaidAction(id: number, paid: boolean) {
  return run((q) => m.setPaid(q, v.check(v.id, id), v.check(v.flag, paid)));
}
export async function payInvoiceAction(args: { card_id: number; month: YearMonth; account_id: number; amount_cents: number; date: IsoDate }) {
  return run((q) => m.payInvoice(q, v.check(v.invoicePayment, args)));
}
export async function adjustBalanceAction(args: { account_id: number; target_cents: number; date: IsoDate; description?: string }) {
  return run((q) => m.adjustBalance(q, v.check(v.balanceAdjustment, args)));
}
export async function saveAccountAction(input: m.AccountInput, id?: number) {
  return run((q) => m.saveAccount(q, v.check(v.accountInput, input), v.check(v.optionalId, id)));
}
export async function setAccountInTotalAction(id: number, inTotal: boolean) {
  return run((q) => m.setAccountInTotal(q, v.check(v.id, id), v.check(v.flag, inTotal)));
}
export async function archiveAccountAction(id: number, archived: boolean) {
  return run((q) => m.archiveAccount(q, v.check(v.id, id), v.check(v.flag, archived)));
}
export async function deleteAccountAction(id: number) {
  return run((q) => m.deleteAccount(q, v.check(v.id, id)));
}
export async function saveCardAction(input: m.CardInput, id?: number) {
  return run((q) => m.saveCard(q, v.check(v.cardInput, input), v.check(v.optionalId, id)));
}
export async function archiveCardAction(id: number, archived: boolean) {
  return run((q) => m.archiveCard(q, v.check(v.id, id), v.check(v.flag, archived)));
}
export async function saveCategoryAction(input: m.CategoryInput, id?: number) {
  return run((q) => m.saveCategory(q, v.check(v.categoryInput, input), v.check(v.optionalId, id)));
}
export async function deleteCategoryAction(id: number, moveTo: number | null) {
  return run((q) => m.deleteCategory(q, v.check(v.id, id), v.check(v.id.nullable(), moveTo)));
}
export async function archiveCategoryAction(id: number, archived: boolean) {
  return run((q) => m.archiveCategory(q, v.check(v.id, id), v.check(v.flag, archived)));
}
export async function saveTagAction(name: string, id?: number) {
  return run((q) => m.saveTag(q, v.check(v.tagName, name), v.check(v.optionalId, id)));
}
export async function deleteTagAction(id: number) {
  return run((q) => m.deleteTag(q, v.check(v.id, id)));
}
export async function bulkTransactionsAction(ids: number[], op: m.BulkOp) {
  return run((q) => m.bulkTransactions(q, v.check(v.ids, ids), v.check(v.bulkOp, op)));
}
export async function saveReserveAction(input: r.ReserveInput) {
  return run((q) => r.saveReserve(q, v.check(v.reserveInput, input)));
}
export async function saveReserveWithAccountAction(input: r.ReserveInput, account: r.NewReserveAccount) {
  return run((q) => r.saveReserveWithAccount(q, v.check(v.reserveInput, input), v.check(v.newReserveAccount, account)));
}
export async function moveReserveAction(input: r.MoveInput) {
  return run((q) => r.moveReserve(q, v.check(v.reserveMove, input)));
}
export async function markCelebratedAction(cents: number) {
  return run((q) => r.markCelebrated(q, v.check(v.cents, cents)));
}
export async function postReserveYieldAction(args: { account_id: number; amount_cents: number }) {
  return run((q) => r.postReserveYield(q, v.check(v.reserveYield, args)));
}
export async function deleteReserveAction() {
  return run((q) => r.deleteReserve(q));
}

export async function saveInvestmentAccountsAction(ids: number[]) {
  return run((q) => i.saveInvestmentAccounts(q, v.check(v.ids, ids)));
}
export async function createInvestmentAccountAction(account: i.NewInvestmentAccount) {
  return run((q) => i.createInvestmentAccount(q, v.check(v.newInvestmentAccount, account)));
}
export async function createInvestmentAction(input: i.InvestmentInput, first: i.InvestmentMoveInput) {
  return run((q) => i.createInvestment(q, v.check(v.investmentInput, input), v.check(v.investmentMove, first)));
}
export async function updateInvestmentAction(id: number, input: Pick<i.InvestmentInput, "name" | "product" | "terms">) {
  return run((q) => i.updateInvestment(q, v.check(v.id, id), v.check(v.investmentEdit, input)));
}
export async function addInvestmentMoveAction(id: number, input: i.InvestmentMoveInput) {
  return run((q) => i.addMove(q, v.check(v.id, id), v.check(v.investmentMove, input)));
}
export async function deleteInvestmentMoveAction(moveId: number) {
  return run((q) => i.deleteMove(q, v.check(v.id, moveId)));
}
export async function deleteInvestmentAction(id: number) {
  return run((q) => i.deleteInvestment(q, v.check(v.id, id)));
}

export async function addFavoriteAction(input: w.FavoriteInput) {
  return run((q) => w.addFavorite(q, v.check(v.favoriteInput, input)));
}
export async function removeFavoriteAction(id: number) {
  return run((q) => w.removeFavorite(q, v.check(v.id, id)));
}
export async function saveWatchFolderAction(name: string, id?: number) {
  return run((q) => w.saveFolder(q, v.check(v.tagName, name), v.check(v.optionalId, id)));
}
export async function deleteWatchFolderAction(id: number) {
  return run((q) => w.deleteFolder(q, v.check(v.id, id)));
}
export async function setFavoriteFoldersAction(id: number, folderIds: number[]) {
  return run((q) => w.setFolders(q, v.check(v.id, id), v.check(v.ids, folderIds)));
}

export async function saveBudgetAction(input: b.BudgetInput) {
  return run((q) => b.saveBudget(q, v.check(v.budgetInput, input)));
}
export async function saveBudgetMonthAction(month: YearMonth, values: MonthValues | null) {
  return run((q) => b.saveBudgetMonth(q, v.check(v.yearMonth, month), v.check(v.monthValues, values)));
}
export async function deleteBudgetAction() {
  return run((q) => b.deleteBudget(q));
}
