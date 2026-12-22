import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ apiFetch: vi.fn(), requireUser: vi.fn(), revalidatePath: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("../src/server/billing/access", () => ({ requireWritable: vi.fn(), subscriptionErrorMessage: () => null }));
vi.mock("../src/server/session", () => ({ requireUser: mocks.requireUser, UnauthorizedError: class UnauthorizedError extends Error {} }));
vi.mock("../src/server/api-client", async (importActual) => ({ ...(await importActual<typeof import("../src/server/api-client")>()), apiFetch: mocks.apiFetch }));

import { ApiError } from "../src/server/api-client";
import { categoryExpenses, categoryTotals, monthTotals } from "../src/server/api/overview";
import { categoryExpensesAction } from "../src/server/api/overview-actions";
import { query } from "../src/server/api/http";

const FOOD = "11111111-1111-4111-8111-111111111111";
const CARD = "22222222-2222-4222-8222-222222222222";
const ACCOUNT = "33333333-3333-4333-8333-333333333333";
const ROW = "44444444-4444-4444-8444-444444444444";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireUser.mockResolvedValue({});
});

describe("query", () => {
  it("leaves out what is not set and repeats a list", () => {
    expect(query({})).toBe("");
    expect(query({ month: "2026-12", ids: undefined, flag: false, list: ["a", "b"], none: [] })).toBe("?month=2026-12&flag=false&list=a&list=b");
  });
});

describe("month totals", () => {
  it("keeps the expense negative, as the home reads it", async () => {
    mocks.apiFetch.mockResolvedValue({ incomeCents: 900000, expenseCents: -432150 });
    expect(await monthTotals("2026-12")).toEqual({ income: 900000, expense: -432150 });
    expect(mocks.apiFetch).toHaveBeenCalledWith("/reports/overview/month-totals?month=2026-12");
  });
});

describe("category totals", () => {
  it("sends the period, kind and basis in uppercase and the filters as lists", async () => {
    mocks.apiFetch.mockResolvedValue([
      { categoryId: FOOD, totalCents: -150000, count: 12 },
      { categoryId: null, totalCents: -4000, count: 1 },
    ]);
    const rows = await categoryTotals({ start: "2026-12-01", end: "2026-12-31", kind: "expense", basis: "purchase", accounts: [ACCOUNT], cards: [CARD], tags: [FOOD] });
    expect(mocks.apiFetch).toHaveBeenCalledWith(`/reports/overview/category-totals?start=2026-12-01&end=2026-12-31&kind=EXPENSE&basis=PURCHASE&accountIds=${ACCOUNT}&cardIds=${CARD}&tagIds=${FOOD}`);
    expect(rows).toEqual([
      { category_id: FOOD, total_cents: -150000, count: 12 },
      { category_id: null, total_cents: -4000, count: 1 },
    ]);
  });

  it("sends only the required parameters without filters", async () => {
    mocks.apiFetch.mockResolvedValue([]);
    await categoryTotals({ start: "2026-12-01", end: "2026-12-31", kind: "income", basis: "invoice" });
    expect(mocks.apiFetch).toHaveBeenCalledWith("/reports/overview/category-totals?start=2026-12-01&end=2026-12-31&kind=INCOME&basis=INVOICE");
  });
});

describe("the sheet behind a slice", () => {
  const payload = [{ id: ROW, description: "Mercado", reportDate: "2026-12-04", date: "2027-01-04", amountCents: -23000, paid: true, accountId: null, cardId: CARD, installmentNumber: 2, installmentTotal: 3 }];
  const full = {
    id: ROW, type: "EXPENSE", description: "Mercado", amountCents: -23000, date: "2027-01-04", purchaseDate: "2026-12-04", paid: true, accountId: null, toAccountId: null, cardId: CARD, invoiceMonth: "2027-01",
    categoryId: FOOD, notes: null, seriesId: null, seriesKind: null, periodicity: null, installmentNumber: 2, installmentTotal: 3, tagIds: [], attachmentCount: 0, budget: null, reserveKind: null, investmentKind: null,
  };
  /** The report answers first, the full rows come next by id. */
  const answer = (rows: unknown[], items: unknown[]) => mocks.apiFetch.mockImplementation(async (path: string) => (path.startsWith("/transactions") ? { items, totals: {} } : rows));

  it("asks for the categories and for the ones with none, and fills the rows by id", async () => {
    answer(payload, [full]);
    const rows = await categoryExpenses("2026-12", [FOOD, null]);
    expect(mocks.apiFetch).toHaveBeenCalledWith(`/reports/overview/category-expenses?month=2026-12&categoryIds=${FOOD}&uncategorized=true`);
    expect(mocks.apiFetch).toHaveBeenCalledWith(`/transactions?ids=${ROW}`);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: ROW, type: "expense", amount_cents: -23000, date: "2027-01-04", purchase_date: "2026-12-04", paid: 1, card_id: CARD, category_id: FOOD, installment_number: 2, installment_total: 3 });
  });

  it("does not ask for uncategorized unless null is among the ids, nor for rows when the report is empty", async () => {
    answer([], []);
    await categoryExpenses("2026-12", [FOOD]);
    expect(mocks.apiFetch).toHaveBeenCalledWith(`/reports/overview/category-expenses?month=2026-12&categoryIds=${FOOD}&uncategorized=false`);
    expect(mocks.apiFetch).toHaveBeenCalledTimes(1);
  });

  it("answers the action without calling the API when there are no categories", async () => {
    expect(await categoryExpensesAction("2026-12", [])).toEqual({ ok: true, data: [] });
    expect(mocks.apiFetch).not.toHaveBeenCalled();
  });

  it("answers the action with the rows, and with a message when the read fails", async () => {
    answer(payload, [full]);
    const ok = await categoryExpensesAction("2026-12", [null]);
    expect(ok.ok && ok.data).toHaveLength(1);
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.apiFetch.mockReset();
    mocks.apiFetch.mockRejectedValueOnce(new ApiError(500, "Erro"));
    expect(await categoryExpensesAction("2026-12", [null])).toEqual({ ok: false, error: "Não foi possível carregar os lançamentos." });
  });
});
