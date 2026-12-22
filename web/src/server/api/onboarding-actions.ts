"use server";

import { apiWrite, type ActionResult } from "./action";
import type { AccountInput, CardInput } from "./accounts";
import type { CategoryInput } from "./catalog";
import { markStarted, saveAccounts, saveCards, saveCategories, saveTags, type ItemResult, type Op } from "./onboarding";

// Server actions of the first-use guide: one call per confirmed step, one answer per item.

const step = async <I>(save: (ops: Op<I>[]) => Promise<ItemResult[]>, ops: Op<I>[]): Promise<ActionResult<ItemResult[]>> =>
  apiWrite(async () => {
    const results = await save(ops);
    if (results.some((r) => !r.error)) await markStarted();
    return results;
  });

export async function saveGuideAccountsAction(ops: Op<AccountInput>[]) {
  return step(saveAccounts, ops);
}
export async function saveGuideCardsAction(ops: Op<CardInput>[]) {
  return step(saveCards, ops);
}
export async function saveGuideCategoriesAction(ops: Op<CategoryInput>[]) {
  return step(saveCategories, ops);
}
export async function saveGuideTagsAction(ops: Op<{ name: string }>[]) {
  return step(saveTags, ops);
}
