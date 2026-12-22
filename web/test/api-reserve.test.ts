import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ apiFetch: vi.fn(), requireUser: vi.fn(), revalidatePath: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("../src/server/billing/access", () => ({ requireWritable: vi.fn(), subscriptionErrorMessage: () => null }));
vi.mock("../src/server/session", () => ({ requireUser: mocks.requireUser, UnauthorizedError: class UnauthorizedError extends Error {} }));
vi.mock("../src/server/api-client", async (importActual) => ({ ...(await importActual<typeof import("../src/server/api-client")>()), apiFetch: mocks.apiFetch }));

import { ApiError } from "../src/server/api-client";
import { deleteReserve, markCelebrated, moveReserve, postReserveYield, readReserve, reserveHistory, reserveMovements, saveReserve, saveReserveWithAccount, type ReserveInput } from "../src/server/api/reserve";
import { deleteReserveAction, markCelebratedAction, moveReserveAction, postReserveYieldAction, saveReserveAction, saveReserveWithAccountAction } from "../src/server/api/reserve-actions";

const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const TX = "33333333-3333-4333-8333-333333333333";

const input: ReserveInput = {
  target_cents: 3000000,
  extra_cents: 50000,
  account_ids: [ACCOUNT],
  yield_kind: "cdi",
  cdi_share: 1,
  cdi_rate: 0.1365,
  fixed_rate: 0,
  plan_mode: "date",
  monthly_cents: 0,
  target_month: "2027-12",
  milestones: [500000, 1000000],
};
const body = {
  targetCents: 3000000,
  extraCents: 50000,
  accountIds: [ACCOUNT],
  yieldKind: "CDI",
  cdiShare: 1,
  cdiRate: 0.1365,
  fixedRate: 0,
  planMode: "DATE",
  monthlyCents: 0,
  targetMonth: "2027-12",
  milestones: [500000, 1000000],
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireUser.mockResolvedValue({});
});

describe("reading the reserve", () => {
  const payload = {
    plan: { ...body, accountIds: [ACCOUNT], celebratedCents: 500000, yieldSince: "2026-12-01" },
    currentCents: 1250000,
    accounts: [{ id: ACCOUNT, name: "Caixinha", institution: "Nubank", color: "8a05be", balanceCents: 1200000, includeInTotal: false }],
    pendingYieldCents: 4210,
  };

  it("maps the plan, the accounts and the yield to the screens' shape", async () => {
    mocks.apiFetch.mockResolvedValue(payload);
    expect(await readReserve()).toEqual({
      plan: {
        target_cents: 3000000,
        extra_cents: 50000,
        account_ids: [ACCOUNT],
        yield_kind: "cdi",
        cdi_share: 1,
        cdi_rate: 0.1365,
        fixed_rate: 0,
        plan_mode: "date",
        monthly_cents: 0,
        target_month: "2027-12",
        milestones: [500000, 1000000],
        celebrated_cents: 500000,
        yield_since: "2026-12-01",
      },
      current_cents: 1250000,
      accounts: [{ id: ACCOUNT, name: "Caixinha", institution: "Nubank", color: "8a05be", balance_cents: 1200000, include_in_total: 0 }],
      pending_yield_cents: 4210,
    });
    expect(mocks.apiFetch).toHaveBeenCalledWith("/reserve");
  });

  it("answers null while there is no reserve, and still fails on other errors", async () => {
    mocks.apiFetch.mockRejectedValueOnce(new ApiError(404, "Not Found"));
    expect(await readReserve()).toBeNull();
    mocks.apiFetch.mockRejectedValueOnce(new ApiError(500, "Erro"));
    await expect(readReserve()).rejects.toBeInstanceOf(ApiError);
  });

  it("lists the movements with lowercase enums and nulls kept", async () => {
    mocks.apiFetch.mockResolvedValue([
      { id: TX, date: "2026-12-10", description: "Resgate da reserva", type: "TRANSFER", reserveKind: "WITHDRAWAL", reason: "HEALTH", notes: "Dentista", otherAccount: "Conta Itaú", cents: -20000, balanceCents: 1180000 },
      { id: OTHER, date: "2026-12-01", description: "Rendimento da reserva", type: "ADJUSTMENT", reserveKind: null, reason: null, notes: null, otherAccount: null, cents: 3000, balanceCents: 1200000 },
    ]);
    expect(await reserveMovements()).toEqual([
      { id: TX, date: "2026-12-10", description: "Resgate da reserva", type: "transfer", reserve_kind: "withdrawal", reason: "health", notes: "Dentista", other_account: "Conta Itaú", cents: -20000, balance_cents: 1180000 },
      { id: OTHER, date: "2026-12-01", description: "Rendimento da reserva", type: "adjustment", reserve_kind: null, reason: null, notes: null, other_account: null, cents: 3000, balance_cents: 1200000 },
    ]);
    expect(mocks.apiFetch).toHaveBeenCalledWith("/reserve/movements?limit=60");
    await reserveMovements(10);
    expect(mocks.apiFetch).toHaveBeenLastCalledWith("/reserve/movements?limit=10");
  });

  it("reads the history by month", async () => {
    mocks.apiFetch.mockResolvedValue([{ month: "2026-11", balanceCents: 1000000 }, { month: "2026-12", balanceCents: 1250000 }]);
    expect(await reserveHistory()).toEqual([{ month: "2026-11", balance_cents: 1000000 }, { month: "2026-12", balance_cents: 1250000 }]);
    expect(mocks.apiFetch).toHaveBeenCalledWith("/reserve/history?months=12");
    await reserveHistory(6);
    expect(mocks.apiFetch).toHaveBeenLastCalledWith("/reserve/history?months=6");
  });
});

describe("changing the reserve", () => {
  it("saves the plan with uppercase enums", async () => {
    mocks.apiFetch.mockResolvedValue({});
    await saveReserve(input);
    expect(mocks.apiFetch).toHaveBeenCalledWith("/reserve", { method: "PUT", json: body });
    await saveReserve({ ...input, yield_kind: "none", plan_mode: "monthly", target_month: null, milestones: null });
    expect(mocks.apiFetch).toHaveBeenLastCalledWith("/reserve", { method: "PUT", json: { ...body, yieldKind: "NONE", planMode: "MONTHLY", targetMonth: null, milestones: null } });
  });

  it("saves the reserve with a new account and returns its id", async () => {
    mocks.apiFetch.mockResolvedValue({ accountId: OTHER, reserve: {} });
    const id = await saveReserveWithAccount(input, { name: "Caixinha", institution: null, color: "8a05be", balance_cents: 900000 });
    expect(id).toBe(OTHER);
    expect(mocks.apiFetch).toHaveBeenCalledWith("/reserve/with-account", { method: "POST", json: { reserve: body, account: { name: "Caixinha", color: "8a05be", balanceCents: 900000 } } });
  });

  it("moves money between accounts and returns the transaction id", async () => {
    mocks.apiFetch.mockResolvedValue({ transactionId: TX });
    expect(await moveReserve({ kind: "withdrawal", amount_cents: 20000, account_id: ACCOUNT, other_account_id: OTHER, date: "2026-12-10", reason: "health", notes: " Dentista " })).toBe(TX);
    expect(mocks.apiFetch).toHaveBeenCalledWith("/reserve/moves", { method: "POST", json: { kind: "WITHDRAWAL", amountCents: 20000, accountId: ACCOUNT, otherAccountId: OTHER, date: "2026-12-10", reason: "HEALTH", notes: "Dentista" } });
  });

  it("drops the reason of a deposit and an empty note", async () => {
    mocks.apiFetch.mockResolvedValue({ transactionId: TX });
    await moveReserve({ kind: "deposit", amount_cents: 10000, account_id: ACCOUNT, other_account_id: null, date: "2026-12-10", reason: "car", notes: "  " });
    expect(mocks.apiFetch).toHaveBeenCalledWith("/reserve/moves", { method: "POST", json: { kind: "DEPOSIT", amountCents: 10000, accountId: ACCOUNT, otherAccountId: null, date: "2026-12-10", reason: null, notes: undefined } });
  });

  it("celebrates a step, posts the yield and deletes the reserve", async () => {
    mocks.apiFetch.mockResolvedValue(undefined);
    await markCelebrated(500000);
    expect(mocks.apiFetch).toHaveBeenLastCalledWith("/reserve/celebrations", { method: "POST", json: { cents: 500000 } });
    await postReserveYield({ account_id: ACCOUNT, amount_cents: 4210 });
    expect(mocks.apiFetch).toHaveBeenLastCalledWith("/reserve/yield", { method: "POST", json: { accountId: ACCOUNT, amountCents: 4210 } });
    await deleteReserve();
    expect(mocks.apiFetch).toHaveBeenLastCalledWith("/reserve", { method: "DELETE" });
  });
});

describe("reserve actions", () => {
  it("answer with the ids the API gave and refresh the pages", async () => {
    mocks.apiFetch.mockResolvedValueOnce(undefined).mockResolvedValueOnce({ accountId: OTHER }).mockResolvedValueOnce({ transactionId: TX }).mockResolvedValue(undefined);
    expect(await saveReserveAction(input)).toEqual({ ok: true, data: undefined });
    expect(await saveReserveWithAccountAction(input, { name: "Caixinha", institution: null, color: null, balance_cents: 0 })).toEqual({ ok: true, data: OTHER });
    expect(await moveReserveAction({ kind: "deposit", amount_cents: 100, account_id: ACCOUNT, other_account_id: null, date: "2026-12-10" })).toEqual({ ok: true, data: TX });
    expect(await markCelebratedAction(500000)).toEqual({ ok: true, data: undefined });
    expect(await postReserveYieldAction({ account_id: ACCOUNT, amount_cents: 100 })).toEqual({ ok: true, data: undefined });
    expect(await deleteReserveAction()).toEqual({ ok: true, data: undefined });
    expect(mocks.revalidatePath).toHaveBeenCalledTimes(6);
  });

  it("show the API's message, such as a withdrawal above the balance", async () => {
    mocks.apiFetch.mockRejectedValue(new ApiError(400, "Regra de negócio", "O valor é maior do que o saldo guardado nesta conta."));
    expect(await moveReserveAction({ kind: "withdrawal", amount_cents: 99999999, account_id: ACCOUNT, other_account_id: null, date: "2026-12-10" })).toEqual({ ok: false, error: "O valor é maior do que o saldo guardado nesta conta." });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});
