import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ apiFetch: vi.fn(), requireUser: vi.fn(), revalidatePath: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("../src/server/billing/access", () => ({ requireWritable: vi.fn(), subscriptionErrorMessage: () => null }));
vi.mock("../src/server/session", () => ({ requireUser: mocks.requireUser, UnauthorizedError: class UnauthorizedError extends Error {} }));
vi.mock("../src/server/api-client", async (importActual) => ({ ...(await importActual<typeof import("../src/server/api-client")>()), apiFetch: mocks.apiFetch }));

import { ApiError } from "../src/server/api-client";
import { archiveAccount, deleteAccount, getAccount, getCard, listAccounts, listCards, saveAccount, saveCard, setAccountInTotal, archiveCard } from "../src/server/api/accounts";
import { archiveAccountAction, archiveCardAction, deleteAccountAction, saveAccountAction, saveCardAction, setAccountInTotalAction } from "../src/server/api/accounts-actions";

const ID = "0d8e1b52-6c52-4d0c-9a77-3a3b2f4d7e10";
const OTHER = "7f1c2d9e-1a3b-4c5d-8e6f-0a1b2c3d4e5f";

const account = { id: ID, name: "Nubank", institution: "Nu Pagamentos", kind: "CHECKING", color: "8a05be", archived: false, includeInTotal: true, position: 2, balanceCents: 123456, forecastCents: 100000 };
const card = { id: OTHER, name: "Visa Gold", institution: null, color: null, limitCents: 500000, closingDay: 5, dueDay: 12, paymentAccountId: ID, archived: true, position: 1 };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireUser.mockResolvedValue({});
});

describe("accounts", () => {
  it("lists accounts as the screens know them", async () => {
    mocks.apiFetch.mockResolvedValue([account, { ...account, id: OTHER, kind: "SAVINGS", archived: true, includeInTotal: false, institution: null, color: null }]);
    const rows = await listAccounts();
    expect(mocks.apiFetch).toHaveBeenCalledWith("/accounts");
    expect(rows[0]).toEqual({ id: ID, name: "Nubank", institution: "Nu Pagamentos", kind: "checking", color: "8a05be", archived: 0, hide_balance: 0, include_in_total: 1, position: 2, balance_cents: 123456, forecast_cents: 100000 });
    expect(rows[1]).toMatchObject({ kind: "savings", archived: 1, include_in_total: 0, institution: null, color: null });
  });

  it("sends includeArchived and until only when asked", async () => {
    mocks.apiFetch.mockResolvedValue([]);
    await listAccounts({ includeArchived: true, until: "2026-12-31" });
    expect(mocks.apiFetch).toHaveBeenCalledWith("/accounts?includeArchived=true&until=2026-12-31");
    await listAccounts({ includeArchived: false });
    expect(mocks.apiFetch).toHaveBeenLastCalledWith("/accounts");
  });

  it("gets one account, or undefined when it does not exist", async () => {
    mocks.apiFetch.mockResolvedValueOnce(account);
    expect(await getAccount(ID)).toMatchObject({ id: ID, balance_cents: 123456 });
    expect(mocks.apiFetch).toHaveBeenCalledWith(`/accounts/${ID}`);
    mocks.apiFetch.mockRejectedValueOnce(new ApiError(404, "Not found", "Conta não encontrada."));
    expect(await getAccount(OTHER)).toBeUndefined();
    mocks.apiFetch.mockRejectedValueOnce(new ApiError(500, "Boom"));
    await expect(getAccount(OTHER)).rejects.toBeInstanceOf(ApiError);
  });

  it("never lets an id leave its path segment", async () => {
    mocks.apiFetch.mockResolvedValue(undefined);
    await deleteAccount("../transactions");
    expect(mocks.apiFetch).toHaveBeenCalledWith("/accounts/..%2Ftransactions", { method: "DELETE" });
  });

  it("creates an account with its opening balance and returns the new id", async () => {
    mocks.apiFetch.mockResolvedValue(account);
    expect(await saveAccount({ name: "  Nubank ", institution: "Nu Pagamentos", kind: "savings", color: "8a05be", include_in_total: false, initial_balance_cents: 5000 })).toBe(ID);
    expect(mocks.apiFetch).toHaveBeenCalledWith("/accounts", { method: "POST", json: { name: "Nubank", institution: "Nu Pagamentos", kind: "SAVINGS", color: "8a05be", includeInTotal: false, initialBalanceCents: 5000 } });
  });

  it("defaults the kind and the total, and drops nulls", async () => {
    mocks.apiFetch.mockResolvedValue(account);
    await saveAccount({ name: "Carteira", institution: null, color: null });
    expect(mocks.apiFetch).toHaveBeenCalledWith("/accounts", { method: "POST", json: { name: "Carteira", kind: "CHECKING", includeInTotal: true } });
  });

  it("replaces an account without the opening balance", async () => {
    mocks.apiFetch.mockResolvedValue(account);
    expect(await saveAccount({ name: "Nubank", initial_balance_cents: 5000 }, ID)).toBe(ID);
    expect(mocks.apiFetch).toHaveBeenCalledWith(`/accounts/${ID}`, { method: "PUT", json: { name: "Nubank", kind: "CHECKING", includeInTotal: true } });
  });

  it("patches the total flag and the archive flag separately", async () => {
    mocks.apiFetch.mockResolvedValue(account);
    await setAccountInTotal(ID, false);
    expect(mocks.apiFetch).toHaveBeenLastCalledWith(`/accounts/${ID}`, { method: "PATCH", json: { inTotal: false } });
    await archiveAccount(ID, true);
    expect(mocks.apiFetch).toHaveBeenLastCalledWith(`/accounts/${ID}`, { method: "PATCH", json: { archived: true } });
  });
});

describe("cards", () => {
  it("lists cards as the screens know them", async () => {
    mocks.apiFetch.mockResolvedValue([card]);
    expect(await listCards({ includeArchived: true })).toEqual([{ id: OTHER, name: "Visa Gold", institution: null, color: null, limit_cents: 500000, closing_day: 5, due_day: 12, payment_account_id: ID, archived: 1, position: 1 }]);
    expect(mocks.apiFetch).toHaveBeenCalledWith("/cards?includeArchived=true");
    await listCards();
    expect(mocks.apiFetch).toHaveBeenLastCalledWith("/cards");
  });

  it("keeps a missing payment account as null and finds one card or none", async () => {
    mocks.apiFetch.mockResolvedValueOnce({ ...card, paymentAccountId: null });
    expect(await getCard(OTHER)).toMatchObject({ payment_account_id: null });
    expect(mocks.apiFetch).toHaveBeenCalledWith(`/cards/${OTHER}`);
    mocks.apiFetch.mockRejectedValueOnce(new ApiError(404, "Not found"));
    expect(await getCard(ID)).toBeUndefined();
  });

  it("creates and replaces a card", async () => {
    mocks.apiFetch.mockResolvedValue(card);
    expect(await saveCard({ name: " Visa Gold ", limit_cents: 500000, closing_day: 5, due_day: 12, payment_account_id: ID, institution: "Itaú", color: "ec7000" })).toBe(OTHER);
    expect(mocks.apiFetch).toHaveBeenLastCalledWith("/cards", { method: "POST", json: { name: "Visa Gold", institution: "Itaú", color: "ec7000", limitCents: 500000, closingDay: 5, dueDay: 12, paymentAccountId: ID } });
    await saveCard({ name: "Visa", limit_cents: 0, closing_day: 1, due_day: 8 }, OTHER);
    expect(mocks.apiFetch).toHaveBeenLastCalledWith(`/cards/${OTHER}`, { method: "PUT", json: { name: "Visa", limitCents: 0, closingDay: 1, dueDay: 8, paymentAccountId: null } });
  });

  it("archives a card", async () => {
    mocks.apiFetch.mockResolvedValue(card);
    await archiveCard(OTHER, false);
    expect(mocks.apiFetch).toHaveBeenCalledWith(`/cards/${OTHER}`, { method: "PATCH", json: { archived: false } });
  });
});

describe("account and card actions", () => {
  it("answer { ok, data } and refresh the pages", async () => {
    mocks.apiFetch.mockResolvedValue(account);
    expect(await saveAccountAction({ name: "Nubank" })).toEqual({ ok: true, data: ID });
    expect(await setAccountInTotalAction(ID, true)).toEqual({ ok: true, data: undefined });
    expect(await archiveAccountAction(ID, true)).toEqual({ ok: true, data: undefined });
    expect(await deleteAccountAction(ID)).toEqual({ ok: true, data: undefined });
    mocks.apiFetch.mockResolvedValue(card);
    expect(await saveCardAction({ name: "Visa", limit_cents: 1, closing_day: 1, due_day: 2 })).toEqual({ ok: true, data: OTHER });
    expect(await archiveCardAction(OTHER, true)).toEqual({ ok: true, data: undefined });
    expect(mocks.revalidatePath).toHaveBeenCalledTimes(6);
  });

  it("show the API's Portuguese message", async () => {
    mocks.apiFetch.mockRejectedValue(new ApiError(409, "Conflict", "Esta conta tem lançamentos. Arquive em vez de excluir."));
    expect(await deleteAccountAction(ID)).toEqual({ ok: false, error: "Esta conta tem lançamentos. Arquive em vez de excluir." });
    mocks.apiFetch.mockRejectedValue(new ApiError(400, "Invalid request", "Invalid", undefined, { errors: [{ field: "name", message: "Informe o nome da conta." }] }));
    expect(await saveAccountAction({ name: " " })).toEqual({ ok: false, error: "Informe o nome da conta." });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});
