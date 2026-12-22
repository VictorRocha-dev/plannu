import { beforeEach, describe, expect, it } from "vitest";
import { AsaasError } from "@/server/billing/asaas";
import { BillingError, cancelSubscription, overviewOf, paymentHistory, startCheckout } from "@/server/billing/service";
import { createBillingStore, type BillingStore } from "@/server/billing/store";
import type { Q } from "@/server/sql";
import { addUser, controlDb, fakeAsaas, payment, subscription } from "./billing-fixtures";

const NOW = new Date("2026-12-15T15:00:00.000Z");
const CPF = "529.982.247-25";

let q: Q;
let store: BillingStore;

beforeEach(async () => {
  q = await controlDb();
  store = createBillingStore(q);
});

describe("startCheckout", () => {
  it("asks for a valid CPF the first time, without calling Asaas", async () => {
    await addUser(q, "u1", { trial_ends_at: "2026-12-22T15:00:00.000Z" });
    const asaas = fakeAsaas({});
    await expect(startCheckout({ store, asaas, userId: "u1", plan: "monthly", cpf: "123.456.789-00", now: NOW })).rejects.toThrow(new BillingError("Informe um CPF válido."));
    await expect(startCheckout({ store, asaas, userId: "u1", plan: "monthly", cpf: null, now: NOW })).rejects.toBeInstanceOf(BillingError);
    expect(asaas.calls).toEqual([]);
  });

  it("creates the customer and a subscription due when the trial ends, and answers the invoice URL", async () => {
    await addUser(q, "u1", { trial_ends_at: "2026-12-22T15:00:00.000Z" });
    const asaas = fakeAsaas({
      findOrCreateCustomer: () => ({ id: "cus_1", deleted: false }),
      createSubscription: () => subscription({ id: "sub_1" }),
      listSubscriptionPayments: () => [payment({ status: "PENDING", invoiceUrl: "https://sandbox.asaas.com/i/abc" })],
    });
    const result = await startCheckout({ store, asaas, userId: "u1", plan: "monthly", cpf: CPF, now: NOW });
    expect(result).toEqual({ url: "https://sandbox.asaas.com/i/abc" });
    expect(asaas.calls[0]).toEqual({ method: "findOrCreateCustomer", args: [{ name: "User u1", email: "u1@example.com", cpfCnpj: "52998224725", externalReference: "u1" }] });
    expect(asaas.calls[1]).toEqual({
      method: "createSubscription",
      args: [{ customer: "cus_1", value: 19.9, cycle: "MONTHLY", nextDueDate: "2026-12-22", description: "Plannu mensal", externalReference: "u1" }],
    });
    const row = await store.get("u1");
    expect(row).toMatchObject({ status: "trialing", plan: "monthly", asaas_customer_id: "cus_1", asaas_subscription_id: "sub_1" });
    // Only the Asaas customer id is kept: no CPF anywhere in the row.
    expect(JSON.stringify(row)).not.toContain("52998224725");
  });

  it("yearly: a YEARLY subscription of R$ 238,80, due today once the trial is over", async () => {
    await addUser(q, "u1", { status: "trialing", trial_ends_at: "2026-12-01T15:00:00.000Z", asaas_customer_id: "cus_1" });
    const asaas = fakeAsaas({
      createSubscription: () => subscription({ id: "sub_y", cycle: "YEARLY" }),
      listSubscriptionPayments: () => [payment({ id: "pay_y", invoiceUrl: "https://sandbox.asaas.com/i/y" })],
    });
    await startCheckout({ store, asaas, userId: "u1", plan: "yearly", cpf: null, now: NOW });
    expect(asaas.calls[0].args[0]).toMatchObject({ customer: "cus_1", value: 238.8, cycle: "YEARLY", nextDueDate: "2026-12-15", description: "Plannu anual" });
  });

  it("coming back after canceling, the first charge is due when the paid period ends", async () => {
    await addUser(q, "u1", { status: "canceled", current_period_end: "2027-01-10", asaas_customer_id: "cus_1", asaas_subscription_id: "sub_old" });
    const asaas = fakeAsaas({
      createSubscription: () => subscription({ id: "sub_new" }),
      listSubscriptionPayments: () => [payment()],
    });
    await startCheckout({ store, asaas, userId: "u1", plan: "monthly", cpf: null, now: NOW });
    expect(asaas.calls.map((c) => c.method)).toEqual(["createSubscription", "listSubscriptionPayments"]);
    expect(asaas.calls[0].args[0]).toMatchObject({ nextDueDate: "2027-01-10" });
    expect((await store.get("u1"))?.asaas_subscription_id).toBe("sub_new");
  });

  it("reuses the open charge of an unpaid subscription of the same plan", async () => {
    await addUser(q, "u1", { status: "past_due", plan: "monthly", asaas_customer_id: "cus_1", asaas_subscription_id: "sub_1" });
    const asaas = fakeAsaas({
      getSubscription: () => subscription({ id: "sub_1", cycle: "MONTHLY" }),
      listSubscriptionPayments: () => [payment({ status: "RECEIVED", invoiceUrl: "https://x/paid" }), payment({ status: "OVERDUE", invoiceUrl: "https://x/overdue" })],
    });
    expect(await startCheckout({ store, asaas, userId: "u1", plan: "monthly", cpf: null, now: NOW })).toEqual({ url: "https://x/overdue" });
    expect(asaas.calls.map((c) => c.method)).toEqual(["getSubscription", "listSubscriptionPayments"]);
  });

  it("switching plan replaces the unpaid subscription: the new id is stored before the old one is removed", async () => {
    await addUser(q, "u1", { status: "trialing", trial_ends_at: "2026-12-22T15:00:00.000Z", plan: "monthly", asaas_customer_id: "cus_1", asaas_subscription_id: "sub_m" });
    let storedWhenCanceled: string | null | undefined;
    const asaas = fakeAsaas({
      getSubscription: () => subscription({ id: "sub_m", cycle: "MONTHLY" }),
      createSubscription: () => subscription({ id: "sub_y", cycle: "YEARLY" }),
      cancelSubscription: async () => {
        storedWhenCanceled = (await store.get("u1"))?.asaas_subscription_id;
        return { deleted: true, id: "sub_m" };
      },
      listSubscriptionPayments: () => [payment({ invoiceUrl: "https://x/yearly" })],
    });
    expect(await startCheckout({ store, asaas, userId: "u1", plan: "yearly", cpf: null, now: NOW })).toEqual({ url: "https://x/yearly" });
    expect(asaas.calls.map((c) => c.method)).toEqual(["getSubscription", "createSubscription", "cancelSubscription", "listSubscriptionPayments"]);
    expect(storedWhenCanceled).toBe("sub_y");
    expect(await store.get("u1")).toMatchObject({ plan: "yearly", asaas_subscription_id: "sub_y" });
  });

  it("refuses an active subscription", async () => {
    await addUser(q, "u1", { status: "active" });
    await expect(startCheckout({ store, asaas: fakeAsaas({}), userId: "u1", plan: "monthly", cpf: CPF, now: NOW })).rejects.toThrow("Sua assinatura já está ativa.");
  });

  it("says so when Asaas has not generated the charge yet", async () => {
    await addUser(q, "u1", { asaas_customer_id: "cus_1", trial_ends_at: "2026-12-22T15:00:00.000Z" });
    const asaas = fakeAsaas({ createSubscription: () => subscription(), listSubscriptionPayments: () => [] });
    await expect(startCheckout({ store, asaas, userId: "u1", plan: "monthly", cpf: null, now: NOW })).rejects.toThrow("A cobrança ainda está sendo gerada");
  });

  it("lets Asaas errors through, typed", async () => {
    await addUser(q, "u1", { trial_ends_at: "2026-12-22T15:00:00.000Z" });
    const asaas = fakeAsaas({ findOrCreateCustomer: () => Promise.reject(new AsaasError("timeout", "slow")) });
    await expect(startCheckout({ store, asaas, userId: "u1", plan: "monthly", cpf: CPF, now: NOW })).rejects.toMatchObject({ kind: "timeout" });
    expect((await store.get("u1"))?.asaas_customer_id).toBeNull();
  });
});

describe("cancelSubscription", () => {
  it("removes the subscription in Asaas and keeps the paid end", async () => {
    await addUser(q, "u1", { status: "active", current_period_end: "2027-01-22", asaas_subscription_id: "sub_1" });
    const asaas = fakeAsaas({ cancelSubscription: () => ({ deleted: true, id: "sub_1" }) });
    await cancelSubscription({ store, asaas, userId: "u1", now: NOW });
    expect(asaas.calls).toEqual([{ method: "cancelSubscription", args: ["sub_1"] }]);
    expect(await store.get("u1")).toMatchObject({ status: "canceled", current_period_end: "2027-01-22" });
  });

  it("still cancels locally when Asaas already removed it (404)", async () => {
    await addUser(q, "u1", { status: "active", asaas_subscription_id: "sub_1" });
    const asaas = fakeAsaas({ cancelSubscription: () => Promise.reject(new AsaasError("http", "not found", { status: 404 })) });
    await cancelSubscription({ store, asaas, userId: "u1", now: NOW });
    expect((await store.get("u1"))?.status).toBe("canceled");
  });

  it("keeps the state when Asaas fails", async () => {
    await addUser(q, "u1", { status: "active", asaas_subscription_id: "sub_1" });
    const asaas = fakeAsaas({ cancelSubscription: () => Promise.reject(new AsaasError("http", "boom", { status: 500 })) });
    await expect(cancelSubscription({ store, asaas, userId: "u1", now: NOW })).rejects.toBeInstanceOf(AsaasError);
    expect((await store.get("u1"))?.status).toBe("active");
  });

  it("has nothing to cancel without a subscription", async () => {
    await addUser(q, "u1", { status: "trialing" });
    await expect(cancelSubscription({ store, asaas: fakeAsaas({}), userId: "u1", now: NOW })).rejects.toThrow("Não há assinatura para cancelar.");
  });
});

describe("overview and history", () => {
  it("trial: days left, no charge before subscribing", async () => {
    await addUser(q, "u1", { status: "trialing", trial_ends_at: "2026-12-22T15:00:00.000Z" });
    expect(await overviewOf(store, "u1", NOW)).toEqual({
      status: "trialing", access: "full", plan: null, trialEndsOn: "2026-12-22", trialDaysLeft: 7, periodEndsOn: null, nextCharge: null, hasCustomer: false, canCancel: false,
    });
  });

  it("active: next charge at the end of the period", async () => {
    await addUser(q, "u1", { status: "active", plan: "yearly", current_period_end: "2027-12-22", asaas_customer_id: "cus_1", asaas_subscription_id: "sub_1" });
    expect(await overviewOf(store, "u1", NOW)).toMatchObject({ access: "full", nextCharge: { date: "2027-12-22", cents: 23880 }, hasCustomer: true, canCancel: true });
  });

  it("canceled: no next charge, nothing to cancel", async () => {
    await addUser(q, "u1", { status: "canceled", plan: "monthly", current_period_end: "2027-01-22", asaas_subscription_id: "sub_1" });
    expect(await overviewOf(store, "u1", NOW)).toMatchObject({ access: "full", nextCharge: null, canCancel: false });
    expect(await overviewOf(store, "nobody", NOW)).toBeNull();
  });

  it("lists the customer's payments newest first, without deleted ones", async () => {
    await addUser(q, "u1", { asaas_customer_id: "cus_1" });
    const asaas = fakeAsaas({
      listCustomerPayments: () => [
        payment({ id: "a", dueDate: "2026-12-22", value: 26, status: "RECEIVED", billingType: "PIX", paymentDate: "2026-12-20", transactionReceiptUrl: "https://x/r" }),
        payment({ id: "b", dueDate: "2027-01-22", value: 26 }),
        payment({ id: "c", dueDate: "2027-02-22", deleted: true }),
      ],
    });
    const history = await paymentHistory({ store, asaas, userId: "u1" });
    expect(history.map((p) => p.id)).toEqual(["b", "a"]);
    expect(history[1]).toMatchObject({ cents: 2600, paidOn: "2026-12-20", method: "PIX", receiptUrl: "https://x/r" });
    expect(asaas.calls[0].args).toEqual(["cus_1"]);
    expect(await paymentHistory({ store, asaas: fakeAsaas({}), userId: "nobody" })).toEqual([]);
  });
});
