import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ apiFetch: vi.fn(), requireUser: vi.fn(), revalidatePath: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("../src/server/session", () => ({ requireUser: mocks.requireUser, UnauthorizedError: class UnauthorizedError extends Error {} }));
vi.mock("../src/server/api-client", async (importActual) => ({ ...(await importActual<typeof import("../src/server/api-client")>()), apiFetch: mocks.apiFetch }));

import { ApiError } from "../src/server/api-client";
import { SUBSCRIPTION_REQUIRED_MESSAGE } from "../src/server/api/action";
import { cancelSubscription, changePaymentMethod, changePlan, readBilling, readPayments, startSubscription } from "../src/server/api/billing";
import { cancelSubscriptionAction, subscribeAction } from "../src/server/api/billing-actions";

const response = (over: Record<string, unknown> = {}) => ({
  enabled: true,
  status: "ACTIVE",
  access: "FULL",
  plan: "MONTHLY",
  periodEndsOn: "2027-01-15",
  nextCharge: { date: "2027-01-15", cents: 1990 },
  hasCustomer: true,
  canCancel: true,
  awaitingPayment: false,
  plans: [{ id: "MONTHLY", label: "Mensal", months: 1, chargeCents: 1990, monthlyCents: 1990 }],
  ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireUser.mockResolvedValue({});
});

describe("billing", () => {
  it("reads the subscription with the screens' lowercase names", async () => {
    mocks.apiFetch.mockResolvedValueOnce(response());
    expect(await readBilling()).toMatchObject({
      status: "active",
      access: "full",
      courtesy: null,
      plan: "monthly",
      periodEndsOn: "2027-01-15",
      nextCharge: { date: "2027-01-15", cents: 1990 },
      hasCustomer: true,
      canCancel: true,
      awaitingPayment: false,
      pending: null,
    });
    expect(mocks.apiFetch).toHaveBeenCalledWith("/billing");
  });

  it("answers null when the server does not charge (self-hosted), so the screens hide it", async () => {
    mocks.apiFetch.mockResolvedValueOnce(response({ enabled: false, status: null, access: "FULL", plan: null, nextCharge: null, canCancel: false, hasCustomer: false, plans: [] }));
    expect(await readBilling()).toBeNull();
  });

  it("reads an account that never paid, one waiting for its first payment and a read-only one", async () => {
    mocks.apiFetch.mockResolvedValueOnce(response({ status: "NONE", access: "READ_ONLY", plan: null, nextCharge: null, hasCustomer: false, canCancel: false }));
    expect(await readBilling()).toMatchObject({ status: "none", access: "read_only", plan: null });
    mocks.apiFetch.mockResolvedValueOnce(response({ status: "NONE", access: "READ_ONLY", plan: "MONTHLY", awaitingPayment: true, nextCharge: null }));
    expect(await readBilling()).toMatchObject({ status: "none", awaitingPayment: true });
    mocks.apiFetch.mockResolvedValueOnce(response({ status: "EXPIRED", access: "READ_ONLY" }));
    expect(await readBilling()).toMatchObject({ status: "expired", access: "read_only" });
  });

  it("reads the payment history as the API sends it", async () => {
    const payments = [{ id: "pay_1", dueDate: "2026-12-15", paidOn: null, cents: 1990, status: "PENDING", method: "PIX", description: null, invoiceUrl: "https://asaas.test/i/1", receiptUrl: null }];
    mocks.apiFetch.mockResolvedValueOnce({ available: true, payments });
    expect(await readPayments()).toEqual({ available: true, payments });
    expect(mocks.apiFetch).toHaveBeenCalledWith("/billing/payments");
    mocks.apiFetch.mockResolvedValueOnce({ available: false, payments: [] });
    expect(await readPayments()).toEqual({ available: false, payments: [] });
  });

  it("reads the courtesy, the card, the next plan and a pending Pix", async () => {
    mocks.apiFetch.mockResolvedValueOnce(response({ courtesy: "GRANTED", courtesyEndsOn: "2027-03-01", method: "CREDIT_CARD", card: { brand: "VISA", last4: "4242" }, nextPlan: "YEARLY",
      plans: [{ id: "YEARLY", label: "Anual", months: 12, chargeCents: 19900, monthlyCents: 1658, savingsPercent: 17 }],
      pendingPayment: { id: "pay_1", method: "PIX", plan: "MONTHLY", cents: 1990, dueDate: "2026-12-22", status: "WAITING", pix: { qrCodePng: "AAA", copyPaste: "000201", expiresAt: "2026-12-22T12:00:00Z" }, boleto: null } }));
    expect(await readBilling()).toMatchObject({
      courtesy: "granted", courtesyEndsOn: "2027-03-01", method: "credit_card", card: { brand: "VISA", last4: "4242" }, nextPlan: "yearly",
      plans: [{ id: "yearly", savingsPercent: 17, monthlyCents: 1658 }],
      pending: { method: "pix", plan: "monthly", status: "waiting", pix: { copyPaste: "000201" }, boleto: null },
    });
  });

  it("subscribes with the plan, the method and the payer, in the API's case", async () => {
    mocks.apiFetch.mockResolvedValue(response({ status: "NONE", pendingPayment: null }));
    await startSubscription("yearly", { method: "pix", holder: { name: "Maria", cpf: "52998224725" } });
    expect(mocks.apiFetch).toHaveBeenLastCalledWith("/billing/subscribe", { method: "POST", json: { plan: "YEARLY", method: "PIX", holder: { name: "Maria", cpf: "52998224725" } } });
  });

  it("changes the method and the plan", async () => {
    mocks.apiFetch.mockResolvedValue(response());
    await changePaymentMethod({ method: "credit_card", card: { holderName: "MARIA", number: "4111111111111111", expiryMonth: "12", expiryYear: "2028", cvv: "123" } });
    expect(mocks.apiFetch).toHaveBeenLastCalledWith("/billing/payment-method", expect.objectContaining({ method: "POST" }));
    await changePlan("yearly");
    expect(mocks.apiFetch).toHaveBeenLastCalledWith("/billing/plan", { method: "POST", json: { plan: "YEARLY" } });
  });

  it("cancels with a POST that carries what the person said", async () => {
    mocks.apiFetch.mockResolvedValue(response({ canCancel: false }));
    await cancelSubscription({ reason: "self_hosting", comment: "Vou testar em casa" });
    expect(mocks.apiFetch).toHaveBeenLastCalledWith("/billing/cancel", { method: "POST", json: { reason: "SELF_HOSTING", comment: "Vou testar em casa" } });
  });
});

describe("billing actions", () => {
  const holder = { name: "Maria", cpf: "529.982.247-25" };

  it("send only the digits of the CPF and of the card, and answer the new overview", async () => {
    mocks.apiFetch.mockResolvedValue(response({ method: "CREDIT_CARD" }));
    const r = await subscribeAction("monthly", { method: "credit_card", holder, card: { holderName: "MARIA", number: "4111 1111 1111 1111", expiryMonth: "12", expiryYear: "2028", cvv: "123" } });
    expect(r).toMatchObject({ ok: true, data: { status: "active", method: "credit_card" } });
    expect(mocks.apiFetch).toHaveBeenCalledWith("/billing/subscribe", { method: "POST", json: { plan: "MONTHLY", method: "CREDIT_CARD", holder: { name: "Maria", cpf: "52998224725" }, card: { holderName: "MARIA", number: "4111111111111111", expiryMonth: "12", expiryYear: "2028", cvv: "123" } } });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it("refuse a plan that does not exist without calling the API", async () => {
    expect(await subscribeAction("weekly" as never, { method: "pix", holder })).toEqual({ ok: false, error: "Escolha um plano para assinar." });
    expect(mocks.apiFetch).not.toHaveBeenCalled();
  });

  it("show the bank's refusal as the API wrote it, and their own message when Asaas is out", async () => {
    const refused = "O cartão foi recusado pelo banco. Confira os dados ou tente outro cartão.";
    mocks.apiFetch.mockRejectedValueOnce(new ApiError(422, "Unprocessable Entity", refused, undefined, { code: "card_refused" }));
    expect(await subscribeAction("monthly", { method: "credit_card", holder })).toEqual({ ok: false, error: refused });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.apiFetch.mockRejectedValueOnce(new ApiError(503, "Service Unavailable", "Asaas did not answer"));
    expect(await subscribeAction("monthly", { method: "pix", holder })).toEqual({ ok: false, error: "Pagamentos indisponíveis no momento. Tente de novo em instantes." });
    log.mockRestore();
  });

  it("never logs the card when a call fails", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.apiFetch.mockRejectedValueOnce(new ApiError(500, "Server Error"));
    await subscribeAction("monthly", { method: "credit_card", holder, card: { holderName: "MARIA", number: "4111111111111111", expiryMonth: "12", expiryYear: "2028", cvv: "123" } });
    expect(JSON.stringify(log.mock.calls)).not.toContain("4111");
    log.mockRestore();
  });

  it("subscribing and canceling work for a read-only account: only another 402 would say otherwise", async () => {
    mocks.apiFetch.mockRejectedValueOnce(new ApiError(402, "Payment Required", undefined, undefined, { code: "subscription_required" }));
    expect(await cancelSubscriptionAction({ reason: null, comment: "" })).toEqual({ ok: false, error: SUBSCRIPTION_REQUIRED_MESSAGE });
    mocks.apiFetch.mockResolvedValueOnce(response({ canCancel: false }));
    expect(await cancelSubscriptionAction({ reason: null, comment: "" })).toMatchObject({ ok: true });
  });

  it("an answer that is not one never stops the cancellation", async () => {
    mocks.apiFetch.mockResolvedValue(response({ canCancel: false }));
    expect(await cancelSubscriptionAction({ reason: "hacked" as never, comment: `  ${"a".repeat(600)}  ` })).toMatchObject({ ok: true });
    expect(mocks.apiFetch).toHaveBeenLastCalledWith("/billing/cancel", { method: "POST", json: { reason: null, comment: "a".repeat(500) } });
    await cancelSubscriptionAction({ reason: "other", comment: "   " });
    expect(mocks.apiFetch).toHaveBeenLastCalledWith("/billing/cancel", { method: "POST", json: { reason: "OTHER", comment: null } });
  });

  it("say so when there is nothing to cancel", async () => {
    mocks.apiFetch.mockRejectedValueOnce(new ApiError(409, "Conflict", "Não há assinatura para cancelar."));
    expect(await cancelSubscriptionAction({ reason: null, comment: "" })).toEqual({ ok: false, error: "Não há assinatura para cancelar." });
  });
});
