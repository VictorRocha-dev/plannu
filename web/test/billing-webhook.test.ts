import { beforeEach, describe, expect, it, vi } from "vitest";
import { createBillingStore, type BillingStore, type SubscriptionRecord } from "@/server/billing/store";
import { handleWebhookRequest, storedPayload, tokenMatches, type AsaasEvent } from "@/server/billing/webhook";
import type { Q } from "@/server/sql";
import { addUser, controlDb } from "./billing-fixtures";

const TOKEN = "whsec_0123456789abcdef0123456789abcdef";
const NOW = new Date("2026-12-15T15:00:00.000Z");

let q: Q;
let store: BillingStore;

const post = (body: unknown, token: string | null = TOKEN, s: BillingStore = store) =>
  handleWebhookRequest(
    new Request("http://localhost/api/billing/webhook", {
      method: "POST",
      headers: { "content-type": "application/json", ...(token === null ? {} : { "asaas-access-token": token }) },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
    { token: TOKEN, getStore: async () => s, now: () => NOW },
  );

let seq = 0;
const paymentEvent = (event: string, payment: Partial<NonNullable<AsaasEvent["payment"]>> = {}): AsaasEvent => ({
  id: `evt_${++seq}`,
  event,
  payment: { id: "pay_1", subscription: "sub_1", value: 26, dueDate: "2026-12-22", ...payment },
});
const subscriptionEvent = (event: string, id = "sub_1"): AsaasEvent => ({ id: `evt_${++seq}`, event, subscription: { id } });

const row = async (userId = "u1") => (await store.get(userId)) as SubscriptionRecord;
const events = async () => (await q.get<{ n: number }>("SELECT count(*) AS n FROM billing_events"))!.n;

beforeEach(async () => {
  q = await controlDb();
  store = createBillingStore(q);
  await addUser(q, "u1", { status: "trialing", trial_ends_at: "2026-12-22T15:00:00.000Z", plan: "monthly", asaas_customer_id: "cus_1", asaas_subscription_id: "sub_1" });
});

describe("webhook: authentication and body", () => {
  it("answers 401 to a missing or wrong token, before reading anything", async () => {
    const getStore = vi.fn();
    for (const token of [null, "", "wrong", `${TOKEN}x`, TOKEN.slice(0, -1)]) {
      const res = await handleWebhookRequest(
        new Request("http://localhost/api/billing/webhook", { method: "POST", headers: token === null ? {} : { "asaas-access-token": token }, body: "{}" }),
        { token: TOKEN, getStore },
      );
      expect(res.status).toBe(401);
    }
    expect(getStore).not.toHaveBeenCalled();
  });

  it("answers 401 to everything when ASAAS_WEBHOOK_TOKEN is not set", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const res = await handleWebhookRequest(new Request("http://localhost/x", { method: "POST", headers: { "asaas-access-token": "" }, body: "{}" }), { token: undefined, getStore: vi.fn() });
    expect(res.status).toBe(401);
    spy.mockRestore();
  });

  it("compares tokens in constant time and exactly", () => {
    expect(tokenMatches(TOKEN, TOKEN)).toBe(true);
    expect(tokenMatches(TOKEN.toUpperCase(), TOKEN)).toBe(false);
    expect(tokenMatches(null, TOKEN)).toBe(false);
    expect(tokenMatches(TOKEN, undefined)).toBe(false);
  });

  it("answers 400 to a body that is not an event", async () => {
    expect((await post("not json")).status).toBe(400);
    expect((await post({ event: "PAYMENT_RECEIVED" })).status).toBe(400);
    expect((await post({ id: "evt_x" })).status).toBe(400);
    expect(await events()).toBe(0);
  });
});

describe("webhook: idempotency", () => {
  it("applies an event once; a redelivery answers 200 and changes nothing", async () => {
    const event = paymentEvent("PAYMENT_CONFIRMED");
    const first = await post(event);
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({ received: true, outcome: "applied" });
    expect((await row()).current_period_end).toBe("2027-01-22");

    // Something else changes the row; the redelivery must not apply the old event again.
    await store.update("u1", { status: "past_due" }, NOW);
    const again = await post(event);
    expect(again.status).toBe(200);
    expect(await again.json()).toEqual({ received: true, outcome: "duplicate" });
    expect((await row()).status).toBe("past_due");
    expect(await events()).toBe(1);
  });

  it("forgets the event and answers 500 when applying fails, so the retry works", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const broken: BillingStore = { ...store, update: async () => Promise.reject(new Error("db down")) };
    const event = paymentEvent("PAYMENT_RECEIVED");
    expect((await post(event, TOKEN, broken)).status).toBe(500);
    expect(await events()).toBe(0);
    expect(String(spy.mock.calls[0]?.[0])).toContain(event.id);
    spy.mockRestore();
    expect((await post(event)).status).toBe(200);
    expect((await row()).status).toBe("active");
  });

  it("stores the payload without card or document data", async () => {
    const event = {
      ...paymentEvent("PAYMENT_CONFIRMED"),
      payment: { id: "pay_1", subscription: "sub_1", value: 26, dueDate: "2026-12-22", creditCard: { creditCardNumber: "8829", creditCardToken: "tok" }, cpfCnpj: "52998224725" },
    } as AsaasEvent;
    await post(event);
    const stored = (await q.get<{ payload: string; type: string }>("SELECT payload, type FROM billing_events"))!;
    expect(stored.type).toBe("PAYMENT_CONFIRMED");
    expect(stored.payload).not.toContain("8829");
    expect(stored.payload).not.toContain("52998224725");
    expect(stored.payload).not.toContain("tok");
    expect(JSON.parse(stored.payload).payment.id).toBe("pay_1");
    expect(storedPayload(event)).toBe(stored.payload);
  });
});

describe("webhook: transitions", () => {
  it("PAYMENT_CONFIRMED and PAYMENT_RECEIVED: active, period from the due date", async () => {
    await post(paymentEvent("PAYMENT_CONFIRMED", { dueDate: "2026-12-22" }));
    expect(await row()).toMatchObject({ status: "active", plan: "monthly", current_period_end: "2027-01-22", updated_at: NOW.toISOString() });
    // RECEIVED of the same charge (Pix/card credit) keeps the same end.
    await post(paymentEvent("PAYMENT_RECEIVED", { dueDate: "2026-12-22" }));
    expect((await row()).current_period_end).toBe("2027-01-22");
    // The next month's charge extends it.
    await post(paymentEvent("PAYMENT_RECEIVED", { id: "pay_2", dueDate: "2027-01-22" }));
    expect((await row()).current_period_end).toBe("2027-02-22");
    // A late event of an old charge never shortens it.
    await post(paymentEvent("PAYMENT_RECEIVED", { id: "pay_0", dueDate: "2026-11-22" }));
    expect((await row()).current_period_end).toBe("2027-02-22");
  });

  it("a yearly charge covers twelve months and sets the plan from its value", async () => {
    await store.update("u1", { plan: null }, NOW);
    await post(paymentEvent("PAYMENT_RECEIVED", { value: 238.8, dueDate: "2026-12-22" }));
    expect(await row()).toMatchObject({ status: "active", plan: "yearly", current_period_end: "2027-12-22" });
  });

  it("a month end due date is clamped (31/01 + 1 month = 28/02)", async () => {
    await post(paymentEvent("PAYMENT_CONFIRMED", { dueDate: "2027-01-31" }));
    expect((await row()).current_period_end).toBe("2027-02-28");
  });

  it("PAYMENT_OVERDUE: past_due, unless the charge is of a period already paid", async () => {
    await post(paymentEvent("PAYMENT_CONFIRMED", { dueDate: "2026-12-22" }));
    await post(paymentEvent("PAYMENT_OVERDUE", { id: "pay_0", dueDate: "2026-11-22" }));
    expect((await row()).status).toBe("active");
    await post(paymentEvent("PAYMENT_OVERDUE", { id: "pay_2", dueDate: "2027-01-22" }));
    expect(await row()).toMatchObject({ status: "past_due", current_period_end: "2027-01-22" });
    // Paid late: active again, a month after that due date.
    await post(paymentEvent("PAYMENT_RECEIVED", { id: "pay_2", dueDate: "2027-01-22" }));
    expect(await row()).toMatchObject({ status: "active", current_period_end: "2027-02-22" });
  });

  it("PAYMENT_OVERDUE of the first charge during the trial: past_due", async () => {
    await post(paymentEvent("PAYMENT_OVERDUE"));
    expect((await row()).status).toBe("past_due");
  });

  it("PAYMENT_OVERDUE does not reopen a canceled subscription", async () => {
    await store.update("u1", { status: "canceled" }, NOW);
    await post(paymentEvent("PAYMENT_OVERDUE"));
    expect((await row()).status).toBe("canceled");
  });

  it("PAYMENT_REFUNDED: canceled, paid access ends today", async () => {
    await post(paymentEvent("PAYMENT_CONFIRMED"));
    await post(paymentEvent("PAYMENT_REFUNDED"));
    expect(await row()).toMatchObject({ status: "canceled", current_period_end: "2026-12-15" });
  });

  it("PAYMENT_DELETED: canceled when nothing was paid, ignored on an active plan", async () => {
    await post(paymentEvent("PAYMENT_DELETED"));
    expect((await row()).status).toBe("canceled");

    await store.update("u1", { status: "active", current_period_end: "2027-01-22" }, NOW);
    const res = await post(paymentEvent("PAYMENT_DELETED", { id: "pay_2" }));
    expect(await res.json()).toEqual({ received: true, outcome: "ignored" });
    expect(await row()).toMatchObject({ status: "active", current_period_end: "2027-01-22" });
  });

  it("PAYMENT_DELETED of an overdue charge: canceled, keeping the paid end", async () => {
    await store.update("u1", { status: "past_due", current_period_end: "2027-01-22" }, NOW);
    await post(paymentEvent("PAYMENT_DELETED"));
    expect(await row()).toMatchObject({ status: "canceled", current_period_end: "2027-01-22" });
  });

  it("SUBSCRIPTION_DELETED and SUBSCRIPTION_INACTIVATED: canceled, keeping the paid end", async () => {
    await post(paymentEvent("PAYMENT_CONFIRMED"));
    await post(subscriptionEvent("SUBSCRIPTION_DELETED"));
    expect(await row()).toMatchObject({ status: "canceled", current_period_end: "2027-01-22" });

    await addUser(q, "u2", { status: "active", asaas_subscription_id: "sub_2", current_period_end: "2027-03-01" });
    await post(subscriptionEvent("SUBSCRIPTION_INACTIVATED", "sub_2"));
    expect(await row("u2")).toMatchObject({ status: "canceled", current_period_end: "2027-03-01" });
  });

  it("ignores events of other subscriptions, one-off charges, comp users and unhandled types (still recorded)", async () => {
    const outcomes = [];
    for (const event of [
      paymentEvent("PAYMENT_CONFIRMED", { subscription: "sub_replaced" }),
      paymentEvent("PAYMENT_CONFIRMED", { subscription: null }),
      paymentEvent("PAYMENT_CREATED"),
      subscriptionEvent("SUBSCRIPTION_UPDATED"),
    ]) {
      outcomes.push((await (await post(event)).json()).outcome);
    }
    expect(outcomes).toEqual(["ignored", "ignored", "ignored", "ignored"]);
    expect((await row()).status).toBe("trialing");
    expect(await events()).toBe(4);

    await addUser(q, "boss", { status: "comp", asaas_subscription_id: "sub_comp" });
    await post(subscriptionEvent("SUBSCRIPTION_DELETED", "sub_comp"));
    expect((await row("boss")).status).toBe("comp");
  });
});
