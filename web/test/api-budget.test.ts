import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ apiFetch: vi.fn(), requireUser: vi.fn(), revalidatePath: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("../src/server/session", () => ({ requireUser: mocks.requireUser, UnauthorizedError: class UnauthorizedError extends Error {} }));
vi.mock("../src/server/api-client", async (importActual) => ({ ...(await importActual<typeof import("../src/server/api-client")>()), apiFetch: mocks.apiFetch }));

import { ApiError } from "../src/server/api-client";
import { budgetTransactions, deleteBudget, lastPlaces, readBudget, readBudgetMonth, saveBudget, saveBudgetMonth, usualIncome } from "../src/server/api/budget";
import { deleteBudgetAction, saveBudgetAction, saveBudgetMonthAction } from "../src/server/api/budget-actions";

const HOME = "11111111-1111-4111-8111-111111111111";
const SAVE = "22222222-2222-4222-8222-222222222222";
const FREE_TX = "33333333-3333-4333-8333-333333333333";
const CATEGORY = "44444444-4444-4444-8444-444444444444";
const notFound = () => new ApiError(404, "Not Found", "Crie o orçamento primeiro.");

const planPayload = {
  totalCents: 500000,
  parts: [
    { id: HOME, name: "Contas fixas", icon: "home", color: "5468dc", kind: "SPENDING", amountCents: 250000 },
    { id: SAVE, name: "Guardar", icon: "piggy", color: "c2417f", kind: "SAVING", amountCents: 50000 },
  ],
};
const planView = {
  total_cents: 500000,
  parts: [
    { id: HOME, name: "Contas fixas", icon: "home", color: "5468dc", kind: "spending", amount_cents: 250000 },
    { id: SAVE, name: "Guardar", icon: "piggy", color: "c2417f", kind: "saving", amount_cents: 50000 },
  ],
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireUser.mockResolvedValue({});
});

describe("reading the budget", () => {
  it("maps the plan to the screens' shape", async () => {
    mocks.apiFetch.mockResolvedValue(planPayload);
    expect(await readBudget()).toEqual(planView);
    expect(mocks.apiFetch).toHaveBeenCalledWith("/budget");
  });

  it("answers null while there is no budget, and still fails on other errors", async () => {
    mocks.apiFetch.mockRejectedValueOnce(notFound());
    expect(await readBudget()).toBeNull();
    mocks.apiFetch.mockRejectedValueOnce(notFound());
    expect(await readBudgetMonth("2026-12")).toBeNull();
    mocks.apiFetch.mockRejectedValueOnce(new ApiError(500, "Erro"));
    await expect(readBudget()).rejects.toBeInstanceOf(ApiError);
  });

  it("maps a month: parts, Livre and the totals", async () => {
    mocks.apiFetch.mockResolvedValue({
      month: "2026-12",
      adjusted: true,
      plan: planPayload,
      totalCents: 480000,
      parts: [
        { id: HOME, name: "Contas fixas", icon: "home", color: "5468dc", kind: "SPENDING", limitCents: 250000, usedCents: 270000, pendingCents: 30000, leftCents: 0, leftAfterPendingCents: -50000, overCents: 20000 },
        { id: SAVE, name: "Guardar", icon: "piggy", color: "c2417f", kind: "SAVING", limitCents: 50000, usedCents: 20000, pendingCents: 0, leftCents: 30000, leftAfterPendingCents: 30000, overCents: 0 },
      ],
      free: { limitCents: 180000, usedCents: 40000, pendingCents: 0, leftCents: 120000, leftAfterPendingCents: 90000, overCents: 0, coveredCents: 20000 },
      availableCents: 120000,      availableAfterPendingCents: 90000,
      unplacedCents: 9900,
    });
    expect(await readBudgetMonth("2026-12")).toEqual({
      month: "2026-12",
      adjusted: true,
      plan: planView,
      total_cents: 480000,
      parts: [
        { id: HOME, name: "Contas fixas", icon: "home", color: "5468dc", kind: "spending", limit_cents: 250000, used_cents: 270000, pending_cents: 30000, left_cents: 0, after_pending_cents: -50000, over_cents: 20000 },
        { id: SAVE, name: "Guardar", icon: "piggy", color: "c2417f", kind: "saving", limit_cents: 50000, used_cents: 20000, pending_cents: 0, left_cents: 30000, after_pending_cents: 30000, over_cents: 0 },
      ],
      free: { limit_cents: 180000, used_cents: 40000, pending_cents: 0, left_cents: 120000, after_pending_cents: 90000, over_cents: 0, covered_cents: 20000 },
      available_cents: 120000,      available_after_pending_cents: 90000,
      unplaced_cents: 9900,
    });
    expect(mocks.apiFetch).toHaveBeenCalledWith("/budget/months/2026-12");
  });
});

describe("what sits around the budget", () => {
  it("lists the transactions of a place with the screens' fields", async () => {
    mocks.apiFetch.mockResolvedValue([
      {
        id: FREE_TX, type: "EXPENSE", description: "Padaria", amountCents: -1850, date: "2026-12-03", purchaseDate: "2026-12-03", paid: true, accountId: HOME, toAccountId: null, cardId: null, invoiceMonth: null,
        categoryId: CATEGORY, notes: null, seriesId: null, seriesKind: null, periodicity: null, installmentNumber: null, installmentTotal: null, tagIds: [HOME, SAVE], attachmentCount: 2, budget: "free",
      },
      {
        id: SAVE, type: "EXPENSE", description: "Geladeira", amountCents: -30000, date: "2026-12-05", purchaseDate: "2026-12-01", paid: false, accountId: null, toAccountId: null, cardId: HOME, invoiceMonth: "2027-01",
        categoryId: null, notes: "Em 3x", seriesId: CATEGORY, seriesKind: "INSTALLMENT", periodicity: "MONTHLY", installmentNumber: 1, installmentTotal: 3, tagIds: [], attachmentCount: 0, budget: HOME,
      },
    ]);
    const rows = await budgetTransactions("2026-12", "free");
    expect(mocks.apiFetch).toHaveBeenCalledWith("/transactions/budget-place?month=2026-12&place=free");
    expect(rows[0]).toMatchObject({ id: FREE_TX, type: "expense", paid: 1, tag_ids: `${HOME},${SAVE}`, budget_rule: "free", budget_part_id: null, attachment_count: 2, category_id: CATEGORY, account_id: HOME });
    expect(rows[1]).toMatchObject({ type: "expense", paid: 0, card_id: HOME, invoice_month: "2027-01", series_kind: "installment", tag_ids: null, budget_rule: "part", budget_part_id: HOME, installment_number: 1, purchase_date: "2026-12-01" });
  });

  it("asks for the expenses in no part with the place none, and a part by its id", async () => {
    mocks.apiFetch.mockResolvedValue([]);
    expect(await budgetTransactions("2026-12", null)).toEqual([]);
    expect(mocks.apiFetch).toHaveBeenLastCalledWith("/transactions/budget-place?month=2026-12&place=none");
    await budgetTransactions("2026-12", HOME);
    expect(mocks.apiFetch).toHaveBeenLastCalledWith(`/transactions/budget-place?month=2026-12&place=${HOME}`);
  });

  it("reads the last places by category", async () => {
    mocks.apiFetch.mockResolvedValue({ [CATEGORY]: "free", [SAVE]: HOME });
    expect(await lastPlaces()).toEqual({ [CATEGORY]: "free", [SAVE]: HOME });
    expect(mocks.apiFetch).toHaveBeenCalledWith("/budget/last-places");
  });

  it("reads the usual income, null when the API has no content", async () => {
    mocks.apiFetch.mockResolvedValueOnce({ cents: 450000, months: 5 });
    expect(await usualIncome()).toEqual({ cents: 450000, months: 5 });
    expect(mocks.apiFetch).toHaveBeenCalledWith("/budget/usual-income");
    mocks.apiFetch.mockResolvedValueOnce(undefined);
    expect(await usualIncome()).toBeNull();
  });
});

describe("changing the budget", () => {
  it("sends the plan with new parts without an id and kinds in uppercase", async () => {
    mocks.apiFetch.mockResolvedValue(planPayload);
    await saveBudget({
      total_cents: 500000,
      parts: [
        { id: HOME, name: " Contas fixas ", icon: "home", color: "5468dc", kind: "spending", amount_cents: 250000 },
        { id: null, name: "Guardar", icon: "piggy", color: "c2417f", kind: "saving", amount_cents: 50000 },
      ],
    });
    expect(mocks.apiFetch).toHaveBeenCalledWith("/budget", {
      method: "PUT",
      json: {
        totalCents: 500000,
        parts: [
          { id: HOME, name: "Contas fixas", icon: "home", color: "5468dc", kind: "SPENDING", amountCents: 250000 },
          { name: "Guardar", icon: "piggy", color: "c2417f", kind: "SAVING", amountCents: 50000 },
        ],
      },
    });
  });

  it("sets the values of a month, or takes it back to the plan", async () => {
    mocks.apiFetch.mockResolvedValue(undefined);
    await saveBudgetMonth("2026-12", { total_cents: 480000, amounts: { [HOME]: 240000 } });
    expect(mocks.apiFetch).toHaveBeenCalledWith("/budget/months/2026-12", { method: "PUT", json: { totalCents: 480000, amounts: { [HOME]: 240000 } } });
    await saveBudgetMonth("2026-12", null);
    expect(mocks.apiFetch).toHaveBeenLastCalledWith("/budget/months/2026-12", { method: "DELETE" });
  });

  it("deletes the budget", async () => {
    mocks.apiFetch.mockResolvedValue(undefined);
    await deleteBudget();
    expect(mocks.apiFetch).toHaveBeenCalledWith("/budget", { method: "DELETE" });
  });
});

describe("budget actions", () => {
  it("answer ok and refresh the pages", async () => {
    mocks.apiFetch.mockResolvedValue(undefined);
    expect(await saveBudgetAction({ total_cents: 100000, parts: [] })).toEqual({ ok: true, data: undefined });
    expect(await saveBudgetMonthAction("2026-12", null)).toEqual({ ok: true, data: undefined });
    expect(await deleteBudgetAction()).toEqual({ ok: true, data: undefined });
    expect(mocks.revalidatePath).toHaveBeenCalledTimes(3);
  });

  it("show the API's message when the plan is refused", async () => {
    mocks.apiFetch.mockRejectedValue(new ApiError(400, "Dados inválidos", "Confira.", undefined, { errors: [{ field: "parts", message: "Duas partes estão com o mesmo nome." }] }));
    expect(await saveBudgetAction({ total_cents: 100000, parts: [] })).toEqual({ ok: false, error: "Duas partes estão com o mesmo nome." });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});
