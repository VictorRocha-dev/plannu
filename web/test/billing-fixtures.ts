import { createClient } from "@libsql/client";
import { sql, type Q } from "@/server/sql";
import type { AsaasClient, AsaasPayment, AsaasSubscription } from "@/server/billing/asaas";
import type { SubscriptionRecord } from "@/server/billing/store";

// Billing tests: a temporary control database with the three tables of the contract, and fakes of Asaas.

export async function controlDb(): Promise<Q> {
  const db = createClient({ url: ":memory:" });
  await db.executeMultiple(`
    CREATE TABLE users (id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT);
    CREATE TABLE subscriptions (
      user_id TEXT PRIMARY KEY REFERENCES users(id),
      status TEXT NOT NULL CHECK (status IN ('trialing','active','past_due','canceled','expired','comp')),
      plan TEXT CHECK (plan IN ('monthly','yearly') OR plan IS NULL),
      trial_ends_at TEXT,
      current_period_end TEXT,
      asaas_customer_id TEXT,
      asaas_subscription_id TEXT,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE billing_events (id TEXT PRIMARY KEY, type TEXT NOT NULL, payload TEXT NOT NULL, received_at TEXT NOT NULL);
  `);
  return sql(db);
}

export async function addUser(q: Q, id: string, row: Partial<Omit<SubscriptionRecord, "user_id">> = {}) {
  await q.run("INSERT INTO users (id, email, name) VALUES (?, ?, ?)", [id, `${id}@example.com`, `User ${id}`]);
  await q.run(
    `INSERT INTO subscriptions (user_id, status, plan, trial_ends_at, current_period_end, asaas_customer_id, asaas_subscription_id, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      row.status ?? "trialing",
      row.plan ?? null,
      row.trial_ends_at ?? null,
      row.current_period_end ?? null,
      row.asaas_customer_id ?? null,
      row.asaas_subscription_id ?? null,
      row.updated_at ?? "2026-12-01T00:00:00.000Z",
    ],
  );
}

export const payment = (over: Partial<AsaasPayment> = {}): AsaasPayment => ({
  id: "pay_1",
  customer: "cus_1",
  subscription: "sub_1",
  value: 26,
  status: "PENDING",
  billingType: "UNDEFINED",
  dueDate: "2026-12-22",
  paymentDate: null,
  clientPaymentDate: null,
  description: "Plannu mensal",
  invoiceUrl: "https://sandbox.asaas.com/i/pay_1",
  transactionReceiptUrl: null,
  deleted: false,
  ...over,
});

export const subscription = (over: Partial<AsaasSubscription> = {}): AsaasSubscription => ({
  id: "sub_1",
  customer: "cus_1",
  value: 26,
  cycle: "MONTHLY",
  billingType: "UNDEFINED",
  nextDueDate: "2026-12-22",
  status: "ACTIVE",
  deleted: false,
  externalReference: "u1",
  ...over,
});

type Calls = { method: keyof AsaasClient; args: unknown[] }[];

/** An Asaas client whose methods answer from `impl` (or fail when called without one), recording every call. */
export function fakeAsaas(impl: Partial<Record<keyof AsaasClient, (...args: never[]) => unknown>>): AsaasClient & { calls: Calls } {
  const calls: Calls = [];
  const names = ["findOrCreateCustomer", "createSubscription", "getSubscription", "cancelSubscription", "listSubscriptionPayments", "getPayment", "listCustomerPayments"] as const;
  const client = { env: "sandbox", calls } as unknown as AsaasClient & { calls: Calls };
  for (const name of names) {
    (client as unknown as Record<string, unknown>)[name] = async (...args: unknown[]) => {
      calls.push({ method: name, args });
      const fn = impl[name] as ((...a: unknown[]) => unknown) | undefined;
      if (!fn) throw new Error(`unexpected Asaas call: ${name}`);
      return fn(...args);
    };
  }
  return client;
}
