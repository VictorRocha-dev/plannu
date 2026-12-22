import "server-only";
import { listAccounts, listCards } from "./accounts";
import { listCategories, listTags } from "./catalog";
import { apiFetch } from "../api-client";
import type { Schemas } from "./types";

// The numbers of "Seus dados" in Configurações: the small lists of the cadastros, and one light call for the lançamentos.

export type DataStats = { transactions: number; accounts: number; cards: number; categories: number; tags: number; first: string | null };

export async function dataStats(): Promise<DataStats> {
  const [accounts, cards, categories, tags, transactions] = await Promise.all([
    listAccounts({ includeArchived: true }),
    listCards({ includeArchived: true }),
    listCategories({ includeArchived: true }),
    listTags(),
    // Every lançamento, bill payments and adjustments included: the API counts them, nothing is downloaded.
    apiFetch<Schemas["TransactionStatsResponse"]>("/transactions/stats"),
  ]);
  return {
    transactions: transactions.count,
    accounts: accounts.length,
    cards: cards.length,
    categories: categories.filter((c) => c.kind !== "system").length,
    tags: tags.length,
    first: transactions.firstDate,
  };
}
