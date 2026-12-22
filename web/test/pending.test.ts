import { beforeAll, describe, expect, it } from "vitest";
import { createTransaction, saveAccount, saveCard } from "@/server/mutations";

// repo.ts reads through getQ: with the login off it is the owner's database, here PLANNU_DB in memory.
let pendingItems: typeof import("@/server/repo").pendingItems;
let categoryTotals: typeof import("@/server/repo").categoryTotals;
let reportTransactions: typeof import("@/server/repo").reportTransactions;

beforeAll(async () => {
  process.env.PLANNU_DB = ":memory:";
  // Without login the owner's database is the one from before accounts: PLANNU_DB.
  process.env.AUTH_DISABLED = "true";
  delete process.env.TURSO_DATABASE_URL;
  const { getQ } = await import("@/server/db");
  ({ pendingItems, categoryTotals, reportTransactions } = await import("@/server/repo"));
  const q = await getQ();
  const account = await saveAccount(q, { name: "Itau" });
  const card = await saveCard(q, { name: "Itaú - Crédito", limit_cents: 505000, closing_day: 4, due_day: 10, payment_account_id: account });
  const monthly = { mode: "fixed", periodicity: "monthly" } as const;
  await createTransaction(q, { kind: "expense", description: "Garagem", amount_cents: 20000, date: "2026-12-20", paid: false, origin: { type: "account", id: account }, category_id: null, repeat: monthly });
  await createTransaction(q, { kind: "expense", description: "Academia", amount_cents: 14990, date: "2026-12-13", paid: true, origin: { type: "card", id: card }, category_id: null, repeat: monthly });
  await createTransaction(q, { kind: "income", description: "Salário", amount_cents: 400000, date: "2027-01-07", paid: false, origin: { type: "account", id: account }, category_id: null, repeat: monthly });
});

describe("pendingItems", () => {
  it("lists expenses and card bills due up to the same day three months ahead", async () => {
    const items = await pendingItems("expense", "2026-12-12");
    expect(items.map((i) => `${i.kind} ${i.date}`)).toEqual([
      "transaction 2026-12-20",
      "invoice 2027-01-10",
      "transaction 2027-01-20",
      "invoice 2027-02-10",
      "transaction 2027-02-20",
      "invoice 2027-03-10",
    ]);
  });

  it("lists three months of incomes", async () => {
    expect((await pendingItems("income", "2026-12-12")).map((i) => i.date)).toEqual(["2027-01-07", "2027-02-07", "2027-03-07"]);
  });

  it("carries the lançamento of each item for its details, and none for a card bill", async () => {
    const items = await pendingItems("expense", "2026-12-12");
    for (const item of items) {
      if (item.kind === "transaction") expect(item.transaction).toMatchObject({ id: item.transaction_id, description: item.description, amount_cents: item.amount_cents, date: item.date });
      else expect(item.transaction).toBeNull();
    }
  });
});

describe("the home's Maiores gastos", () => {
  it("lists the same lançamentos its total counts, card purchases by purchase date", async () => {
    const month = { start: "2026-12-01", end: "2026-12-31", kind: "expense", basis: "purchase" } as const;
    const [total] = await categoryTotals(month);
    const rows = await reportTransactions({ ...month, categoryIds: [null] });
    // The card purchase of the 13th goes to January's bill but counts in December.
    expect(rows.map((r) => `${r.description} ${r.card_id ? r.purchase_date : r.date}`).sort()).toEqual(["Academia 2026-12-13", "Garagem 2026-12-20"]);
    expect(rows.reduce((s, r) => s + r.amount_cents, 0)).toBe(total.total_cents);
  });
});
