import "server-only";
import { listAccounts, listCards } from "./accounts";
import { listCategories, listTags } from "./catalog";
import { listTransactions } from "./transactions";

// The numbers of "Seus dados" in Configurações. The API has no summary of them yet, so they come from the lists.

export type DataStats = { transactions: number; accounts: number; cards: number; categories: number; tags: number; first: string | null };

export async function dataStats(): Promise<DataStats> {
  const [accounts, cards, categories, tags, transactions] = await Promise.all([
    listAccounts({ includeArchived: true }),
    listCards({ includeArchived: true }),
    listCategories({ includeArchived: true }),
    listTags(),
    // Every lançamento, bill payments and adjustments included: only the count and the oldest date are used.
    listTransactions({ start: "0001-01-01", end: "9999-12-31" }),
  ]);
  const dates = transactions.map((t) => t.date).sort();
  return {
    transactions: transactions.length,
    accounts: accounts.length,
    cards: cards.length,
    categories: categories.filter((c) => c.kind !== "system").length,
    tags: tags.length,
    first: dates[0] ?? null,
  };
}
