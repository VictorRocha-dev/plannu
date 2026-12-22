import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ apiFetch: vi.fn(), requireUser: vi.fn(), revalidatePath: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("../src/server/billing/access", () => ({ requireWritable: vi.fn(), subscriptionErrorMessage: () => null }));
vi.mock("../src/server/session", () => ({ requireUser: mocks.requireUser, UnauthorizedError: class UnauthorizedError extends Error {} }));
vi.mock("../src/server/session-token", () => ({ currentTokens: vi.fn() }));
vi.mock("../src/server/api-client", async (importOriginal) => ({ ...(await importOriginal<typeof import("../src/server/api-client")>()), apiFetch: mocks.apiFetch }));

import { ApiError } from "../src/server/api-client";
import * as i from "../src/server/api/invoices";
import { payInvoiceAction } from "../src/server/api/invoices-actions";

const CARD = "11111111-1111-4111-8111-111111111111";
const CARD2 = "44444444-4444-4444-8444-444444444444";
const ACC = "22222222-2222-4222-8222-222222222222";
const CAT = "33333333-3333-4333-8333-333333333333";
const T1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const T2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

const tx = (over: Record<string, unknown> = {}) => ({
  id: T1, type: "EXPENSE", description: "Aluguel", amountCents: -150000, date: "2026-12-05", purchaseDate: "2026-12-05", paid: false, accountId: ACC, toAccountId: null, cardId: null, invoiceMonth: null,
  categoryId: CAT, notes: null, seriesId: null, seriesKind: null, periodicity: null, installmentNumber: null, installmentTotal: null, tagIds: [], attachmentCount: 0, budget: null, ...over,
});
const cardPayload = (id: string, over: Record<string, unknown> = {}) => ({ id, name: " Nubank ", institution: "Nu", color: "#820ad1", limitCents: 500000, closingDay: 3, dueDay: 10, paymentAccountId: ACC, archived: false, position: 0, ...over });
const invoice = (over: Record<string, unknown> = {}) => ({ cardId: CARD, month: "2026-12", totalCents: -80000, carriedCents: 0, paidCents: 20000, movedCents: 0, closingDate: "2026-12-03", dueDate: "2026-12-10", status: "OPEN", ...over });
const summary = (over: Record<string, unknown> = {}) => ({ id: CARD, name: "Nubank", limitCents: 500000, closingDay: 3, dueDay: 10, currentInvoice: "2026-12", currentTotalCents: -80000, currentPaidCents: 20000, availableCents: 440000, ...over });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireUser.mockResolvedValue({});
});

describe("card bills", () => {
  it("reads the bills of a card in the screens' shape", async () => {
    mocks.apiFetch.mockResolvedValue([invoice({ carriedCents: -5000, movedCents: -1000 })]);
    expect(await i.cardInvoices({ id: CARD })).toEqual([{ card_id: CARD, month: "2026-12", total_cents: -80000, carried_cents: -5000, paid_cents: 20000, moved_cents: -1000, closing_date: "2026-12-03", due_date: "2026-12-10" }]);
    expect(mocks.apiFetch).toHaveBeenCalledWith(`/cards/${CARD}/invoices`);
  });

  it("reads the items of one bill", async () => {
    mocks.apiFetch.mockResolvedValue([tx({ type: "INVOICE_PAYMENT", cardId: CARD, invoiceMonth: "2026-12", amountCents: 20000 })]);
    const rows = await i.invoiceItems(CARD, "2026-12");
    expect(rows[0]).toMatchObject({ id: T1, type: "invoice_payment", card_id: CARD, invoice_month: "2026-12" });
    expect(mocks.apiFetch).toHaveBeenCalledWith(`/cards/${CARD}/invoices/2026-12/transactions`);
  });

  it("pays a bill from an account", async () => {
    mocks.apiFetch.mockResolvedValue(tx());
    await i.payInvoice({ card_id: CARD, month: "2026-12", account_id: ACC, amount_cents: 60000, date: "2026-12-10" });
    expect(mocks.apiFetch).toHaveBeenCalledWith(`/cards/${CARD}/invoices/2026-12/payments`, { method: "POST", json: { accountId: ACC, amountCents: 60000, date: "2026-12-10" } });
  });

  it("refreshes the pages after paying and shows the API's message when it refuses", async () => {
    mocks.apiFetch.mockResolvedValue(tx());
    expect(await payInvoiceAction({ card_id: CARD, month: "2026-12", account_id: ACC, amount_cents: 1, date: "2026-12-10" })).toEqual({ ok: true, data: undefined });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/", "layout");
    mocks.apiFetch.mockRejectedValue(new ApiError(400, "Invalid", "Informe o valor pago."));
    expect(await payInvoiceAction({ card_id: CARD, month: "2026-12", account_id: ACC, amount_cents: 0, date: "2026-12-10" })).toEqual({ ok: false, error: "Informe o valor pago." });
  });
});

describe("card summaries", () => {
  it("joins each summary with its card, in one round of reads", async () => {
    mocks.apiFetch.mockImplementation(async (path: string) => (path === "/cards" ? [cardPayload(CARD), cardPayload(CARD2, { name: "Inter", color: null })] : [summary(), summary({ id: CARD2, name: "Inter" })]));
    const rows = await i.cardSummaries();
    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual({
      id: CARD, name: " Nubank ", institution: "Nu", color: "#820ad1", limit_cents: 500000, closing_day: 3, due_day: 10, payment_account_id: ACC, archived: 0, position: 0,
      current_invoice: "2026-12", current_total_cents: -80000, current_paid_cents: 20000, available_cents: 440000,
    });
    expect(mocks.apiFetch.mock.calls.map((c) => c[0]).sort()).toEqual(["/cards", "/cards/summaries"]);
  });

  it("still lists a summary whose card the list did not bring", async () => {
    mocks.apiFetch.mockImplementation(async (path: string) => (path === "/cards" ? [] : [summary()]));
    expect((await i.cardSummaries())[0]).toMatchObject({ id: CARD, name: "Nubank", institution: null, payment_account_id: null, archived: 0, available_cents: 440000 });
  });

  const card = { id: CARD, name: "Nubank", institution: null, color: null, limit_cents: 500000, closing_day: 3, due_day: 10, payment_account_id: null, archived: 1 as const, position: 0 };

  it("takes one active card's summary from the API", async () => {
    mocks.apiFetch.mockResolvedValue([summary({ id: CARD2 }), summary()]);
    expect(await i.cardSummary(card, "2026-12-21")).toMatchObject({ id: CARD, archived: 1, current_invoice: "2026-12", available_cents: 440000 });
    expect(mocks.apiFetch).toHaveBeenCalledTimes(1);
  });

  it("works out an archived card's current bill and limit from its bills", async () => {
    mocks.apiFetch.mockResolvedValue([]);
    const bills = [
      { card_id: CARD, month: "2026-11", total_cents: -30000, carried_cents: 0, paid_cents: 0, moved_cents: 0, closing_date: "2026-11-03", due_date: "2026-11-10" },
      { card_id: CARD, month: "2026-12", total_cents: -80000, carried_cents: 0, paid_cents: 20000, moved_cents: 0, closing_date: "2026-12-03", due_date: "2026-12-10" },
    ];
    // Oldest bill still owing is the one shown; the limit is reduced by everything owed up to the current bill.
    expect(await i.cardSummary(card, "2026-12-21", bills)).toMatchObject({ current_invoice: "2026-11", current_total_cents: -30000, current_paid_cents: 0, available_cents: 500000 - 30000 - 60000 });
    // Nothing owing: the current bill (the one after the closing day, due in January) with no use of the limit.
    expect(await i.cardSummary(card, "2026-12-21", [])).toMatchObject({ current_invoice: "2027-01", current_total_cents: 0, current_paid_cents: 0, available_cents: 500000 });
  });

  it("reads the bills itself when the caller gave none", async () => {
    mocks.apiFetch.mockImplementation(async (path: string) => (path === "/cards/summaries" ? [] : [invoice()]));
    expect(await i.cardSummary(card, "2026-12-05")).toMatchObject({ current_invoice: "2026-12", current_total_cents: -80000 });
  });
});

describe("pendingItems", () => {
  const bill = (over: Record<string, unknown> = {}) => ({ kind: "TRANSACTION", id: `t${T1}`, description: "Aluguel", date: "2026-12-05", amountCents: -150000, categoryId: CAT, cardId: null, transactionId: T1, overdue: true, ...over });

  it("lists what is owed, with the full lançamento read by id", async () => {
    mocks.apiFetch.mockImplementation(async (path: string) =>
      path.startsWith("/reports/overview/pending")
        ? [bill(), bill({ kind: "INVOICE", id: `i${CARD}-2027-01`, description: "Fatura Nubank", date: "2027-01-10", amountCents: -60000, categoryId: null, cardId: CARD, transactionId: null, overdue: false }), bill({ id: `t${T2}`, transactionId: T2, date: "2026-12-20", overdue: false })]
        : { items: [tx(), tx({ id: T2, date: "2026-12-20" })], totals: {} },
    );
    const bills = await i.pendingItems("expense", "2026-12-21", 3);
    expect(bills.map((b) => [b.kind, b.id, b.overdue, b.transaction?.id ?? null])).toEqual([
      ["transaction", `t${T1}`, true, T1],
      ["invoice", `i${CARD}-2027-01`, false, null],
      ["transaction", `t${T2}`, false, T2],
    ]);
    expect(bills[1]).toMatchObject({ card_id: CARD, transaction_id: null, amount_cents: -60000, description: "Fatura Nubank" });
    expect(mocks.apiFetch.mock.calls[0][0]).toBe("/reports/overview/pending?kind=EXPENSE");
    const list = new URL(`http://x${mocks.apiFetch.mock.calls[1][0] as string}`);
    expect(list.pathname).toBe("/transactions");
    expect(list.searchParams.getAll("ids")).toEqual([T1, T2]);
    expect(mocks.apiFetch).toHaveBeenCalledTimes(2);
  });

  it("makes no second read for a list of bills only, and asks for incomes by their kind", async () => {
    mocks.apiFetch.mockResolvedValue([bill({ kind: "INVOICE", transactionId: null })]);
    expect(await i.pendingItems("income")).toHaveLength(1);
    expect(mocks.apiFetch).toHaveBeenCalledTimes(1);
    expect(mocks.apiFetch).toHaveBeenCalledWith("/reports/overview/pending?kind=INCOME");
  });
});

describe("agenda", () => {
  it("joins the month's account lançamentos with the bills due in it (one call for all cards), by date", async () => {
    mocks.apiFetch.mockImplementation(async (path: string) => {
      if (path === "/cards/invoices?month=2026-12") return [invoice(), invoice({ cardId: CARD2, totalCents: 0 })];
      if (path.startsWith("/transactions")) return { items: [tx({ id: T2, date: "2026-12-20", type: "INCOME", amountCents: 9000 }), tx({ cardId: CARD, accountId: null, date: "2026-12-04" }), tx()], totals: {} };
      if (path === "/cards?includeArchived=true") return [cardPayload(CARD), cardPayload(CARD2, { name: "Inter" })];
      throw new Error(`unexpected ${path}`);
    });
    const items = await i.agenda("2026-12");
    expect(items.map((x) => [x.id, x.kind, x.date, x.amount_cents, x.paid, x.owed_cents])).toEqual([
      [`t${T1}`, "transaction", "2026-12-05", -150000, false, 0],
      [`i${CARD}-2026-12`, "invoice", "2026-12-10", -80000, false, 60000],
      [`t${T2}`, "transaction", "2026-12-20", 9000, false, 0],
    ]);
    expect(items[1]).toMatchObject({ description: "Fatura Nubank", card_id: CARD, transaction: null });
    expect(items[0].transaction?.id).toBe(T1);
    const list = new URL(`http://x${mocks.apiFetch.mock.calls.map((c) => c[0] as string).find((p) => p.startsWith("/transactions"))!}`);
    expect([list.searchParams.get("start"), list.searchParams.get("end"), list.searchParams.getAll("kinds")]).toEqual(["2026-12-01", "2026-12-31", ["EXPENSE", "INCOME"]]);
  });

  it("names the bill of an archived card, which the API still answers", async () => {
    mocks.apiFetch.mockImplementation(async (path: string) => {
      if (path.startsWith("/cards/invoices")) return [invoice()];
      if (path.startsWith("/transactions")) return { items: [], totals: {} };
      if (path === "/cards?includeArchived=true") return [cardPayload(CARD, { archived: true })];
      throw new Error(`unexpected ${path}`);
    });
    expect((await i.agenda("2026-12"))[0]).toMatchObject({ description: "Fatura Nubank", card_id: CARD });
  });

  it("marks a settled bill as paid", async () => {
    mocks.apiFetch.mockImplementation(async (path: string) => {
      if (path.startsWith("/cards/invoices")) return [invoice({ paidCents: 80000 })];
      if (path.startsWith("/transactions")) return { items: [], totals: {} };
      return [cardPayload(CARD)];
    });
    expect((await i.agenda("2026-12"))[0]).toMatchObject({ paid: true, owed_cents: 0 });
  });
});
