import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ apiFetch: vi.fn(), requireUser: vi.fn(), revalidatePath: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("../src/server/session", () => ({
  requireUser: mocks.requireUser,
  UnauthorizedError: class UnauthorizedError extends Error {},
}));
vi.mock("../src/server/session-token", () => ({ currentTokens: vi.fn() }));
vi.mock("../src/server/api-client", async (importOriginal) => ({ ...(await importOriginal<typeof import("../src/server/api-client")>()), apiFetch: mocks.apiFetch }));

import { ApiError } from "../src/server/api-client";
import type { Schemas } from "../src/server/api/types";
import * as t from "../src/server/api/transactions";
import * as actions from "../src/server/api/transactions-actions";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const C = "33333333-3333-4333-8333-333333333333";
const T1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const T2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const TAG = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const PART = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";

/** A TransactionResponse as the API answers it. */
const payload = (over: Record<string, unknown> = {}): Schemas["TransactionResponse"] => ({
  id: T1,
  type: "EXPENSE",
  description: "Mercado",
  amountCents: -12345,
  date: "2026-12-10",
  purchaseDate: "2026-12-10",
  paid: true,
  accountId: A,
  toAccountId: null,
  cardId: null,
  invoiceMonth: null,
  categoryId: B,
  notes: null,
  seriesId: null,
  seriesKind: null,
  periodicity: null,
  installmentNumber: null,
  installmentTotal: null,
  tagIds: [],
  attachmentCount: 0,
  budget: null, reserveKind: null, investmentKind: null,
  ...over,
}) as Schemas["TransactionResponse"];

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireUser.mockResolvedValue({});
});

describe("toTransaction", () => {
  it("answers the screens' snake_case row with 0/1 flags and lowercase enums", () => {
    expect(t.toTransaction(payload({ type: "INVOICE_PAYMENT", paid: false, seriesId: C, seriesKind: "INSTALLMENT", installmentNumber: 2, installmentTotal: 6, attachmentCount: 3 }))).toEqual({
      id: T1,
      type: "invoice_payment",
      description: "Mercado",
      amount_cents: -12345,
      date: "2026-12-10",
      purchase_date: "2026-12-10",
      paid: 0,
      account_id: A,
      to_account_id: null,
      card_id: null,
      invoice_month: null,
      category_id: B,
      notes: null,
      series_id: C,
      series_kind: "installment",
      installment_number: 2,
      installment_total: 6,
      tag_ids: null,
      budget_rule: null,
      budget_part_id: null,
      attachment_count: 3,
    });
  });

  it("joins the tags with commas, and null when there are none", () => {
    expect(t.toTransaction(payload({ tagIds: [TAG, C] })).tag_ids).toBe(`${TAG},${C}`);
    expect(t.toTransaction(payload({ tagIds: [] })).tag_ids).toBeNull();
  });

  it("splits the budget place into the rule and the part", () => {
    expect(t.toTransaction(payload({ budget: "free" }))).toMatchObject({ budget_rule: "free", budget_part_id: null });
    expect(t.toTransaction(payload({ budget: PART }))).toMatchObject({ budget_rule: "part", budget_part_id: PART });
    expect(t.toTransaction(payload({ budget: null }))).toMatchObject({ budget_rule: null, budget_part_id: null });
  });
});

describe("reads", () => {
  it("lists a period with every filter, the lists repeated and the kinds in capitals", async () => {
    mocks.apiFetch.mockResolvedValue({ items: [payload(), payload({ id: T2 })], totals: { income: 0, expense: -1, transfers: 0, total: -1 } });
    const rows = await t.listTransactions({ start: "2026-12-01", end: "2026-12-31", accounts: [A, B], cards: [C], types: ["expense", "transfer"], categories: [B], tags: [TAG], search: "  mercado " });
    expect(rows.map((r) => r.id)).toEqual([T1, T2]);
    const [path] = mocks.apiFetch.mock.calls[0] as [string];
    const url = new URL(`http://x${path}`);
    expect(url.pathname).toBe("/transactions");
    expect(url.searchParams.get("start")).toBe("2026-12-01");
    expect(url.searchParams.get("end")).toBe("2026-12-31");
    expect(url.searchParams.getAll("accountIds")).toEqual([A, B]);
    expect(url.searchParams.getAll("cardIds")).toEqual([C]);
    expect(url.searchParams.getAll("kinds")).toEqual(["EXPENSE", "TRANSFER"]);
    expect(url.searchParams.getAll("categoryIds")).toEqual([B]);
    expect(url.searchParams.getAll("tagIds")).toEqual([TAG]);
    expect(url.searchParams.get("search")).toBe("mercado");
  });

  it("sends only the period when nothing else is filtered", async () => {
    mocks.apiFetch.mockResolvedValue({ items: [], totals: {} });
    expect(await t.listTransactions({ start: "2026-12-01", end: "2026-12-31", accounts: [], search: " " })).toEqual([]);
    expect(mocks.apiFetch).toHaveBeenCalledWith("/transactions?start=2026-12-01&end=2026-12-31");
  });

  it("gets one lançamento, undefined when it is gone, and rethrows other failures", async () => {
    mocks.apiFetch.mockResolvedValueOnce({ transaction: payload(), previousId: null, nextId: null });
    expect(await t.getTransaction(T1)).toMatchObject({ id: T1, description: "Mercado" });
    expect(mocks.apiFetch).toHaveBeenCalledWith(`/transactions/${T1}`);
    mocks.apiFetch.mockRejectedValueOnce(new ApiError(404, "Not Found"));
    expect(await t.getTransaction(T1)).toBeUndefined();
    mocks.apiFetch.mockRejectedValueOnce(new ApiError(500, "Boom"));
    await expect(t.getTransaction(T1)).rejects.toMatchObject({ status: 500 });
  });

  it("gives the drawer the row, its series periodicity and its neighbours; null when gone", async () => {
    mocks.apiFetch.mockResolvedValueOnce({ transaction: payload({ seriesId: C, seriesKind: "FIXED", periodicity: "MONTHLY" }), previousId: T2, nextId: null });
    expect(await t.transactionDetails(T1)).toMatchObject({ periodicity: "monthly", previous_id: T2, next_id: null, transaction: { id: T1, series_kind: "fixed" } });
    mocks.apiFetch.mockResolvedValueOnce({ transaction: payload(), previousId: null, nextId: null });
    expect((await t.transactionDetails(T1))?.periodicity).toBeNull();
    mocks.apiFetch.mockRejectedValueOnce(new ApiError(404, "Not Found"));
    expect(await t.transactionDetails(T1)).toBeNull();
  });

  it("finds the full rows of some ids in one read of their period", async () => {
    mocks.apiFetch.mockResolvedValue({ items: [payload(), payload({ id: T2 })], totals: {} });
    const found = await t.transactionsById([T2], { start: "2026-12-01", end: "2026-12-31" }, { types: ["expense"] });
    expect([...found.keys()]).toEqual([T2]);
    expect(mocks.apiFetch).toHaveBeenCalledTimes(1);
    expect(await t.transactionsById([], { start: "2026-12-01", end: "2026-12-31" })).toEqual(new Map());
    expect(mocks.apiFetch).toHaveBeenCalledTimes(1);
  });
});

describe("categoryExpenses", () => {
  const row = (id: string, over: Record<string, unknown> = {}) => ({ id, description: "Mercado", reportDate: "2026-12-10", date: "2026-12-10", amountCents: -500, paid: false, accountId: A, cardId: null, installmentNumber: null, installmentTotal: null, ...over });

  it("asks the report for the family and fills the rows from one read of their period", async () => {
    mocks.apiFetch.mockResolvedValueOnce([row(T1), row(T2, { date: "2026-12-20" })]).mockResolvedValueOnce({ items: [payload({ id: T2, categoryId: C }), payload({ id: T1 })], totals: {} });
    const rows = await t.categoryExpenses("2026-12", [B, C]);
    expect(rows.map((r) => [r.id, r.category_id])).toEqual([
      [T1, B],
      [T2, C],
    ]);
    const first = new URL(`http://x${mocks.apiFetch.mock.calls[0][0] as string}`);
    expect(first.pathname).toBe("/reports/overview/category-expenses");
    expect(first.searchParams.get("month")).toBe("2026-12");
    expect(first.searchParams.getAll("categoryIds")).toEqual([B, C]);
    expect(first.searchParams.has("uncategorized")).toBe(false);
    const second = new URL(`http://x${mocks.apiFetch.mock.calls[1][0] as string}`);
    expect(second.searchParams.get("start")).toBe("2026-12-10");
    expect(second.searchParams.get("end")).toBe("2026-12-20");
    expect(second.searchParams.getAll("kinds")).toEqual(["EXPENSE"]);
    expect(second.searchParams.getAll("categoryIds")).toEqual([B, C]);
  });

  it("reads the whole period when 'Sem categoria' is in the family, and falls back to the report row", async () => {
    mocks.apiFetch.mockResolvedValueOnce([row(T1, { cardId: B, purchaseDate: undefined, reportDate: "2026-11-30", installmentNumber: 1, installmentTotal: 3 })]).mockResolvedValueOnce({ items: [], totals: {} });
    const rows = await t.categoryExpenses("2026-12", [null]);
    expect(new URL(`http://x${mocks.apiFetch.mock.calls[0][0] as string}`).searchParams.get("uncategorized")).toBe("true");
    expect(new URL(`http://x${mocks.apiFetch.mock.calls[1][0] as string}`).searchParams.has("categoryIds")).toBe(false);
    expect(rows[0]).toMatchObject({ id: T1, type: "expense", amount_cents: -500, purchase_date: "2026-11-30", card_id: B, installment_total: 3, paid: 0 });
  });

  it("answers nothing without a second read when the report is empty", async () => {
    mocks.apiFetch.mockResolvedValueOnce([]);
    expect(await t.categoryExpenses("2026-12", [B])).toEqual([]);
    expect(mocks.apiFetch).toHaveBeenCalledTimes(1);
  });
});

describe("writes", () => {
  it("duplicates and answers the new id", async () => {
    mocks.apiFetch.mockResolvedValue(payload({ id: T2 }));
    expect(await t.duplicateTransaction(T1)).toBe(T2);
    expect(mocks.apiFetch).toHaveBeenCalledWith(`/transactions/${T1}/duplicates`, { method: "POST" });
  });

  it("edits a bill payment with its account, amount and date", async () => {
    mocks.apiFetch.mockResolvedValue(payload());
    await t.updateInvoicePayment(T1, { account_id: A, amount_cents: 90000, date: "2026-12-05" });
    expect(mocks.apiFetch).toHaveBeenCalledWith(`/transactions/${T1}/invoice-payment`, { method: "PUT", json: { accountId: A, amountCents: 90000, date: "2026-12-05" } });
  });

  it("creates an installment purchase on a card", async () => {
    mocks.apiFetch.mockResolvedValue([payload({ id: T1 }), payload({ id: T2 })]);
    const ids = await t.createTransaction({
      kind: "expense",
      description: "Notebook",
      amount_cents: 300000,
      date: "2026-12-10",
      paid: false,
      origin: { type: "card", id: C },
      category_id: B,
      tag_ids: [TAG],
      new_tags: ["trabalho"],
      invoice_month: "2027-01",
      budget: PART,
      repeat: { mode: "installment", count: 10, periodicity: "monthly", value: "each" },
    });
    expect(ids).toEqual([T1, T2]);
    expect(mocks.apiFetch).toHaveBeenCalledWith("/transactions", {
      method: "POST",
      json: {
        kind: "EXPENSE",
        description: "Notebook",
        amountCents: 300000,
        date: "2026-12-10",
        paid: false,
        cardId: C,
        categoryId: B,
        budget: PART,
        tagIds: [TAG],
        newTags: ["trabalho"],
        invoiceMonth: "2027-01",
        repeat: { mode: "INSTALLMENT", periodicity: "MONTHLY", count: 10, value: "EACH" },
      },
    });
  });

  it("creates a transfer and a fixed expense with the origin as the account", async () => {
    mocks.apiFetch.mockResolvedValue([payload()]);
    await t.createTransaction({ kind: "transfer", description: "Reserva", amount_cents: 1000, date: "2026-12-10", paid: true, origin: { type: "account", id: A }, to_account_id: B, category_id: null, notes: "mensal" });
    expect(mocks.apiFetch).toHaveBeenLastCalledWith("/transactions", { method: "POST", json: { kind: "TRANSFER", description: "Reserva", amountCents: 1000, date: "2026-12-10", paid: true, accountId: A, toAccountId: B, categoryId: null, notes: "mensal" } });
    await t.createTransaction({ kind: "income", description: "Salário", amount_cents: 5000, date: "2026-12-10", paid: false, origin: { type: "account", id: A }, category_id: B, notes: null, repeat: { mode: "fixed", periodicity: "monthly" } });
    expect(mocks.apiFetch).toHaveBeenLastCalledWith("/transactions", {
      method: "POST",
      json: { kind: "INCOME", description: "Salário", amountCents: 5000, date: "2026-12-10", paid: false, accountId: A, categoryId: B, repeat: { mode: "FIXED", periodicity: "MONTHLY" } },
    });
    await t.createTransaction({ kind: "expense", description: "Café", amount_cents: 500, date: "2026-12-10", paid: true, origin: { type: "account", id: A }, category_id: null, repeat: { mode: "none" } });
    expect(mocks.apiFetch).toHaveBeenLastCalledWith("/transactions", { method: "POST", json: expect.objectContaining({ repeat: { mode: "NONE" } }) });
  });

  it("edits with the scope in the query and answers how many rows changed", async () => {
    mocks.apiFetch.mockResolvedValue([payload(), payload({ id: T2 })]);
    expect(await t.updateTransaction(T1, { description: "Feira", amount_cents: 900, category_id: null, notes: null, budget: "free", origin: { type: "card", id: C }, tag_ids: [], invoice_month: "2027-02" }, "future")).toBe(2);
    expect(mocks.apiFetch).toHaveBeenCalledWith(`/transactions/${T1}?scope=FUTURE`, {
      method: "PATCH",
      json: { description: "Feira", amountCents: 900, cardId: C, categoryId: null, notes: null, budget: "free", tagIds: [], invoiceMonth: "2027-02" },
    });
    await t.updateTransaction(T1, { paid: true, date: "2026-12-12", origin: { type: "account", id: A }, to_account_id: B, new_tags: ["x"] });
    expect(mocks.apiFetch).toHaveBeenLastCalledWith(`/transactions/${T1}?scope=ONE`, { method: "PATCH", json: { paid: true, date: "2026-12-12", accountId: A, toAccountId: B, newTags: ["x"] } });
  });

  it("deletes by scope", async () => {
    mocks.apiFetch.mockResolvedValue(undefined);
    await t.deleteTransaction(T1, "all");
    expect(mocks.apiFetch).toHaveBeenCalledWith(`/transactions/${T1}?scope=ALL`, { method: "DELETE" });
    await t.deleteTransaction(T1);
    expect(mocks.apiFetch).toHaveBeenLastCalledWith(`/transactions/${T1}?scope=ONE`, { method: "DELETE" });
  });

  it("marks paid or unpaid", async () => {
    mocks.apiFetch.mockResolvedValue(payload());
    await t.setPaid(T1, false);
    expect(mocks.apiFetch).toHaveBeenCalledWith(`/transactions/${T1}/paid`, { method: "PATCH", json: { paid: false } });
  });

  it("adjusts a balance and answers the difference", async () => {
    mocks.apiFetch.mockResolvedValue({ deltaCents: -250, transaction: payload() });
    expect(await t.adjustBalance({ account_id: A, target_cents: 10000, date: "2026-12-10", description: "  Acerto " })).toBe(-250);
    expect(mocks.apiFetch).toHaveBeenCalledWith("/transactions/adjustments", { method: "POST", json: { accountId: A, targetCents: 10000, date: "2026-12-10", description: "Acerto" } });
    await t.adjustBalance({ account_id: A, target_cents: 10000, date: "2026-12-10" });
    expect(mocks.apiFetch).toHaveBeenLastCalledWith("/transactions/adjustments", { method: "POST", json: { accountId: A, targetCents: 10000, date: "2026-12-10" } });
  });

  it("maps each bulk operation", async () => {
    mocks.apiFetch.mockResolvedValue({ processed: 2 });
    expect(await t.bulkTransactions([T1, T2], "paid")).toBe(2);
    expect(mocks.apiFetch).toHaveBeenLastCalledWith("/transactions/bulk", { method: "POST", json: { ids: [T1, T2], operation: "PAID" } });
    await t.bulkTransactions([T1], "unpaid");
    expect(mocks.apiFetch).toHaveBeenLastCalledWith("/transactions/bulk", { method: "POST", json: { ids: [T1], operation: "UNPAID" } });
    await t.bulkTransactions([T1], "delete");
    expect(mocks.apiFetch).toHaveBeenLastCalledWith("/transactions/bulk", { method: "POST", json: { ids: [T1], operation: "DELETE" } });
    await t.bulkTransactions([T1], { category_id: null });
    expect(mocks.apiFetch).toHaveBeenLastCalledWith("/transactions/bulk", { method: "POST", json: { ids: [T1], operation: "SET_CATEGORY", categoryId: null } });
    await t.bulkTransactions([T1], { budget: PART });
    expect(mocks.apiFetch).toHaveBeenLastCalledWith("/transactions/bulk", { method: "POST", json: { ids: [T1], operation: "SET_BUDGET", budget: PART } });
  });
});

describe("server actions", () => {
  it("refresh the pages after a change, but not after a read", async () => {
    mocks.apiFetch.mockResolvedValue(payload());
    expect(await actions.setPaidAction(T1, true)).toEqual({ ok: true, data: undefined });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/", "layout");
    mocks.revalidatePath.mockClear();
    mocks.apiFetch.mockResolvedValue({ transaction: payload(), previousId: null, nextId: null });
    expect(await actions.transactionDetailsAction(T1)).toMatchObject({ ok: true, data: { transaction: { id: T1 } } });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("show the API's message for the person", async () => {
    mocks.apiFetch.mockRejectedValue(new ApiError(409, "Conflict", "Faturas de cartão se pagam pela fatura."));
    expect(await actions.setPaidAction(T1, true)).toEqual({ ok: false, error: "Faturas de cartão se pagam pela fatura." });
    mocks.apiFetch.mockRejectedValue(new ApiError(400, "Invalid", "Dados inválidos.", undefined, { errors: [{ field: "description", message: "Informe uma descrição." }] }));
    expect(await actions.createTransactionAction({ kind: "expense", description: "", amount_cents: 1, date: "2026-12-10", paid: true, origin: { type: "account", id: A }, category_id: null })).toEqual({ ok: false, error: "Informe uma descrição." });
  });

  it("hide server failures behind their own message", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.apiFetch.mockRejectedValue(new ApiError(500, "Boom"));
    expect(await actions.transactionDetailsAction(T1)).toEqual({ ok: false, error: "Não foi possível carregar o lançamento." });
    expect(await actions.categoryExpensesAction("2026-12", [B])).toEqual({ ok: false, error: "Não foi possível carregar os lançamentos." });
    expect(await actions.deleteTransactionAction(T1, "one")).toEqual({ ok: false, error: "Não foi possível salvar. Tente de novo." });
    log.mockRestore();
  });

  it("pass every write through with its arguments", async () => {
    mocks.apiFetch.mockResolvedValue([payload()]);
    expect(await actions.createTransactionAction({ kind: "expense", description: "Café", amount_cents: 500, date: "2026-12-10", paid: true, origin: { type: "account", id: A }, category_id: null })).toEqual({ ok: true, data: [T1] });
    expect(await actions.updateTransactionAction(T1, { paid: true }, "all")).toEqual({ ok: true, data: 1 });
    mocks.apiFetch.mockResolvedValue({ deltaCents: 0, transaction: null });
    expect(await actions.adjustBalanceAction({ account_id: A, target_cents: 0, date: "2026-12-10" })).toEqual({ ok: true, data: 0 });
    mocks.apiFetch.mockResolvedValue({ processed: 3 });
    expect(await actions.bulkTransactionsAction([T1], "delete")).toEqual({ ok: true, data: 3 });
    mocks.apiFetch.mockResolvedValue(payload({ id: T2 }));
    expect(await actions.duplicateTransactionAction(T1)).toEqual({ ok: true, data: T2 });
    expect(await actions.updateInvoicePaymentAction(T1, { account_id: A, amount_cents: 1, date: "2026-12-10" })).toEqual({ ok: true, data: undefined });
  });
});
