import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ apiFetch: vi.fn() }));
vi.mock("../src/server/api-client", async (importActual) => ({ ...(await importActual<typeof import("../src/server/api-client")>()), apiFetch: mocks.apiFetch }));

import { cashFlowRows, categoryReport, categorySeries, commitmentsReport, comparisonReport, tagReport } from "../src/server/api/reports";

const FOOD = "11111111-1111-4111-8111-111111111111";
const CARD = "22222222-2222-4222-8222-222222222222";
const ACCOUNT = "33333333-3333-4333-8333-333333333333";
const ROW = "44444444-4444-4444-8444-444444444444";

const row = { id: ROW, description: "Mercado", reportDate: "2026-12-04", date: "2027-01-04", amountCents: -23000, paid: false, accountId: null, cardId: CARD, installmentNumber: 2, installmentTotal: 3 };
const section = (kind: "EXPENSE" | "INCOME") => ({
  kind,
  totalCents: 23000,
  groups: [{ key: FOOD, name: "Alimentação", color: "f97316", icon: "food", totalCents: 23000, share: 1, children: [{ key: FOOD, name: "Alimentação", isParent: true, totalCents: 23000, rows: [row] }] }],
});
const sectionView = (kind: "expense" | "income") => ({
  kind,
  total: 23000,
  groups: [
    {
      key: FOOD, name: "Alimentação", color: "f97316", icon: "food", total: 23000, share: 1,
      children: [
        {
          key: FOOD, name: "Alimentação", isParent: true, total: 23000,
          rows: [{ id: ROW, description: "Mercado", date: "2027-01-04", report_date: "2026-12-04", amount_cents: -23000, paid: 0, account_id: null, card_id: CARD, installment_number: 2, installment_total: 3 }],
        },
      ],
    },
  ],
});

beforeEach(() => vi.clearAllMocks());

describe("category report", () => {
  it("sends the filters and answers the expense and income sections with the rows behind them", async () => {
    mocks.apiFetch.mockResolvedValue({ expenses: section("EXPENSE"), incomes: section("INCOME") });
    const sections = await categoryReport({ month: "2026-12", basis: "installment", categories: [FOOD], accounts: [ACCOUNT], cards: [CARD], paid: false });
    expect(mocks.apiFetch).toHaveBeenCalledWith(`/reports/categories?month=2026-12&basis=INSTALLMENT&categoryIds=${FOOD}&accountIds=${ACCOUNT}&cardIds=${CARD}&paid=false`);
    expect(sections).toEqual([sectionView("expense"), sectionView("income")]);
  });

  it("leaves the filters out when there are none", async () => {
    mocks.apiFetch.mockResolvedValue({ expenses: section("EXPENSE"), incomes: section("INCOME") });
    await categoryReport({ month: "2026-12", basis: "purchase" });
    expect(mocks.apiFetch).toHaveBeenCalledWith("/reports/categories?month=2026-12&basis=PURCHASE");
  });
});

describe("category lines", () => {
  it("answers the periods and one series section per kind", async () => {
    mocks.apiFetch.mockResolvedValue({
      periods: [
        { key: "2026-11-30", label: "30 Nov à 06 Dez", shortLabel: "30 Nov à 06 Dez", start: "2026-12-01", end: "2026-12-06" },
        { key: "2026-12-07", label: "07 Dez à 13 Dez", shortLabel: "07 Dez à 13 Dez", start: "2026-12-07", end: "2026-12-13" },
      ],
      expenses: { kind: "EXPENSE", lines: [{ key: FOOD, name: "Alimentação", color: "f97316", icon: null, valuesCents: [23000, 0] }] },
      incomes: { kind: "INCOME", lines: [] },
    });
    const result = await categorySeries({ month: "2026-12", basis: "purchase", period: "weekly", paid: true });
    expect(mocks.apiFetch).toHaveBeenCalledWith("/reports/categories/series?month=2026-12&basis=PURCHASE&paid=true&period=WEEKLY");
    expect(result.periods[0]).toEqual({ key: "2026-11-30", label: "30 Nov à 06 Dez", shortLabel: "30 Nov à 06 Dez", start: "2026-12-01", end: "2026-12-06" });
    expect(result.sections).toEqual([
      { kind: "expense", lines: [{ key: FOOD, name: "Alimentação", color: "f97316", icon: null, values: [23000, 0] }] },
      { kind: "income", lines: [] },
    ]);
  });
});

describe("tag report", () => {
  it("answers both sections and whether a transaction has more than one tag", async () => {
    mocks.apiFetch.mockResolvedValue({ expenses: section("EXPENSE"), incomes: section("INCOME"), sharedTags: true });
    const result = await tagReport({ month: "2026-12", basis: "invoice" });
    expect(mocks.apiFetch).toHaveBeenCalledWith("/reports/tags?month=2026-12&basis=INVOICE");
    expect(result).toEqual({ sections: [sectionView("expense"), sectionView("income")], sharedTags: true });
  });
});

describe("cash flow", () => {
  const payload = [
    { key: "2026-11-30", label: "30 Nov à 06 Dez", incomeCents: 500000, expenseCents: -120000, resultCents: 380000, balanceCents: 1380000 },
    { key: "2026-12-07", label: "07 Dez à 13 Dez", incomeCents: 0, expenseCents: -30000, resultCents: -30000, balanceCents: 1350000 },
  ];
  const view = [
    { key: "2026-11-30", label: "30 Nov à 06 Dez", income: 500000, expense: -120000, result: 380000, balance: 1380000 },
    { key: "2026-12-07", label: "07 Dez à 13 Dez", income: 0, expense: -30000, result: -30000, balance: 1350000 },
  ];

  it("answers the rows of all accounts", async () => {
    mocks.apiFetch.mockResolvedValue(payload);
    expect(await cashFlowRows({ month: "2026-12", period: "weekly" })).toEqual(view);
    expect(mocks.apiFetch).toHaveBeenCalledWith("/reports/cash-flow?month=2026-12&period=WEEKLY&includeUnpaid=false");
  });

  it("asks for one account and for the pending items", async () => {
    mocks.apiFetch.mockResolvedValue(payload);
    await cashFlowRows({ month: "2026-12", period: "cumulative", account: ACCOUNT, includeUnpaid: true });
    expect(mocks.apiFetch).toHaveBeenCalledWith(`/reports/cash-flow?month=2026-12&period=CUMULATIVE&accountId=${ACCOUNT}&includeUnpaid=true`);
  });
});

describe("commitments", () => {
  it("maps months, installment plans and fixed expenses", async () => {
    mocks.apiFetch.mockResolvedValue({
      months: [{ month: "2026-12", installmentsCents: 30000, fixedCents: 12000, totalCents: 42000, incomeCents: 500000 }],
      plans: [{ key: ROW, description: "Geladeira", categoryId: FOOD, accountId: null, cardId: CARD, amountCents: 30000, nextNumber: 2, count: 3, left: 2, owedCents: 60000, lastMonth: "2027-02" }],
      fixed: [{ key: FOOD, description: "Internet", categoryId: null, accountId: ACCOUNT, cardId: null, amountCents: 12000, nextDate: "2026-12-10" }],
    });
    expect(await commitmentsReport("2026-12")).toEqual({
      months: [{ month: "2026-12", installments: 30000, fixed: 12000, total: 42000, income: 500000 }],
      plans: [{ key: ROW, description: "Geladeira", category_id: FOOD, account_id: null, card_id: CARD, amount: 30000, nextNumber: 2, count: 3, left: 2, owed: 60000, lastMonth: "2027-02" }],
      fixed: [{ key: FOOD, description: "Internet", category_id: null, account_id: ACCOUNT, card_id: null, amount: 12000, nextDate: "2026-12-10" }],
    });
    expect(mocks.apiFetch).toHaveBeenCalledWith("/reports/commitments?month=2026-12");
  });
});

describe("comparison", () => {
  const group = { key: FOOD, name: "Alimentação", color: "f97316", icon: "food", nowCents: 80000, beforeCents: 50000, diffCents: 30000, change: 0.6, children: [{ key: FOOD, name: "Alimentação", isParent: true, nowCents: 80000, beforeCents: 50000, diffCents: 30000 }] };
  const sectionPayload = (kind: "EXPENSE" | "INCOME") => ({ kind, nowCents: 80000, beforeCents: 50000, diffCents: 30000, change: 0.6, up: [group], down: [], same: [] });
  const payload = (day: number | null) => ({ first: "2026-11", second: "2026-12", day, expenses: sectionPayload("EXPENSE"), incomes: sectionPayload("INCOME") });
  const groupView = { key: FOOD, name: "Alimentação", color: "f97316", icon: "food", now: 80000, before: 50000, diff: 30000, change: 0.6, children: [{ key: FOOD, name: "Alimentação", isParent: true, now: 80000, before: 50000, diff: 30000 }] };

  it("compares two months, cut at today's day", async () => {
    mocks.apiFetch.mockResolvedValue(payload(21));
    const result = await comparisonReport({ first: "2026-11", second: "2026-12", basis: "purchase" });
    expect(mocks.apiFetch).toHaveBeenCalledTimes(1);
    expect(mocks.apiFetch).toHaveBeenCalledWith("/reports/comparison?first=2026-11&second=2026-12&basis=PURCHASE&wholeMonth=false");
    expect(result).toEqual({
      first: "2026-11",
      second: "2026-12",
      day: 21,
      expenses: { kind: "expense", now: 80000, before: 50000, diff: 30000, change: 0.6, up: [groupView], down: [], same: [] },
      incomes: { kind: "income", now: 80000, before: 50000, diff: 30000, change: 0.6, up: [groupView], down: [], same: [] },
    });
  });

  it("asks for the average with the API's word and answers it as media", async () => {
    mocks.apiFetch.mockResolvedValue(payload(null));
    const result = await comparisonReport({ first: "media", second: "2026-12", basis: "invoice" });
    expect(mocks.apiFetch).toHaveBeenCalledWith("/reports/comparison?first=average&second=2026-12&basis=INVOICE&wholeMonth=false");
    expect(result.first).toBe("media");
    expect(result.day).toBeNull();
  });

  it("keeps the day of the cut when whole months are asked, so the screen can offer the switch back", async () => {
    mocks.apiFetch.mockImplementation(async (path: string) => payload(path.includes("wholeMonth=true") ? null : 21));
    const result = await comparisonReport({ first: "2026-11", second: "2026-12", basis: "purchase", wholeMonth: true });
    expect(mocks.apiFetch).toHaveBeenCalledTimes(2);
    expect(mocks.apiFetch).toHaveBeenCalledWith("/reports/comparison?first=2026-11&second=2026-12&basis=PURCHASE&wholeMonth=true");
    expect(result.day).toBe(21);
  });
});
