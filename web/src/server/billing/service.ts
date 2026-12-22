import "server-only";
import { todayIso } from "@/domain/dates";
import { cpfDigits, isValidCpf } from "@/features/billing/cpf";
import { PLANS, PRODUCT_NAME, type PlanId } from "@/features/billing/pricing";
import { accessOf, type Access } from "./access";
import { AsaasError, centsToValue, valueToCents, type AsaasClient, type AsaasCycle, type AsaasPayment, type AsaasPaymentStatus } from "./asaas";
import { dayOf, daysLeft, endOf, laterDay } from "./dates";
import type { BillingStore, SubscriptionStatus } from "./store";

// What the subscription page does: its overview, "Assinar" (Asaas customer + subscription, then the hosted invoice),
// "Cancelar assinatura" and the payment history. Store and Asaas client are passed in, so tests use fakes.

/** A problem the user can act on; its message is shown as is (pt-BR). */
export class BillingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BillingError";
  }
}

const CYCLES: Record<PlanId, AsaasCycle> = { monthly: "MONTHLY", yearly: "YEARLY" };
const OPEN: AsaasPaymentStatus[] = ["PENDING", "OVERDUE"];

export interface BillingOverview {
  status: SubscriptionStatus;
  access: Access;
  plan: PlanId | null;
  /** Brasília day the trial ends. */
  trialEndsOn: string | null;
  trialDaysLeft: number | null;
  /** Last day of the paid period. */
  periodEndsOn: string | null;
  /** The next charge Asaas will make, when the subscription is on. */
  nextCharge: { date: string; cents: number } | null;
  /** The CPF was already given (an Asaas customer exists). */
  hasCustomer: boolean;
  canCancel: boolean;
}

export interface PaymentEntry {
  id: string;
  dueDate: string;
  paidOn: string | null;
  cents: number;
  status: AsaasPaymentStatus;
  method: AsaasPayment["billingType"];
  description: string | null;
  /** The Asaas invoice (pay it, or see it). */
  invoiceUrl: string | null;
  receiptUrl: string | null;
}

export async function overviewOf(store: BillingStore, userId: string, now: Date): Promise<BillingOverview | null> {
  const row = await store.get(userId);
  if (!row) return null;
  const trialEnd = endOf(row.trial_ends_at);
  const subscribed = Boolean(row.asaas_subscription_id) && row.status !== "canceled" && row.status !== "expired" && row.status !== "comp";
  const nextChargeDate = row.status === "active" || row.status === "past_due" ? row.current_period_end : row.status === "trialing" ? laterDay(dayOf(row.trial_ends_at), todayIso(now)) : null;
  return {
    status: row.status,
    access: accessOf(row, now),
    plan: row.plan,
    trialEndsOn: dayOf(row.trial_ends_at),
    trialDaysLeft: row.status === "trialing" && trialEnd ? daysLeft(trialEnd, now) : null,
    periodEndsOn: row.current_period_end,
    nextCharge: subscribed && row.plan && nextChargeDate ? { date: nextChargeDate, cents: PLANS[row.plan].chargeCents } : null,
    hasCustomer: Boolean(row.asaas_customer_id),
    canCancel: subscribed,
  };
}

/**
 * "Assinar": makes sure there is an Asaas customer (the CPF is needed only the first time), reuses the open charge of
 * the same plan or creates the subscription, and answers the Asaas invoice URL, where the customer picks Pix, boleto
 * or card. The first charge is due when the trial (or the paid period) ends, so subscribing early loses no day.
 */
export async function startCheckout(args: { store: BillingStore; asaas: AsaasClient; userId: string; plan: PlanId; cpf?: string | null; now: Date }): Promise<{ url: string }> {
  const { store, asaas, userId, plan, now } = args;
  const row = await store.get(userId);
  if (!row) throw new BillingError("Assinatura não encontrada. Entre de novo.");
  if (row.status === "active" || row.status === "comp") throw new BillingError("Sua assinatura já está ativa.");

  const customer = row.asaas_customer_id ?? (await createCustomer(store, asaas, userId, args.cpf ?? "", now));

  // A subscription already created for this plan, still unpaid: its open charge is the one to pay.
  const previous = row.status === "canceled" ? null : row.asaas_subscription_id;
  if (previous) {
    const reusable = await openInvoice(asaas, previous, CYCLES[plan]);
    if (reusable) {
      if (row.plan !== plan) await store.update(userId, { plan }, now);
      return { url: reusable };
    }
  }

  const today = todayIso(now);
  const startsOn = laterDay(today, laterDay(row.status === "trialing" ? dayOf(row.trial_ends_at) : null, row.status === "canceled" ? row.current_period_end : null)) ?? today;
  const subscription = await asaas.createSubscription({
    customer,
    value: centsToValue(PLANS[plan].chargeCents),
    cycle: CYCLES[plan],
    nextDueDate: startsOn,
    description: `${PRODUCT_NAME} ${PLANS[plan].label.toLowerCase()}`,
    externalReference: userId,
  });
  // The new id is stored before the old subscription goes, so the old one's late webhooks match nothing.
  await store.update(userId, { asaas_subscription_id: subscription.id, plan }, now);
  if (previous && previous !== subscription.id) await asaas.cancelSubscription(previous).catch(() => undefined);

  const url = await firstOpenInvoice(asaas, subscription.id);
  if (!url) throw new BillingError("A cobrança ainda está sendo gerada. Tente de novo em instantes.");
  return { url };
}

/** "Cancelar assinatura": removes it in Asaas (no new charges); the paid period stays usable until its end. */
export async function cancelSubscription(args: { store: BillingStore; asaas: AsaasClient; userId: string; now: Date }): Promise<void> {
  const { store, asaas, userId, now } = args;
  const row = await store.get(userId);
  if (!row?.asaas_subscription_id || row.status === "canceled" || row.status === "comp") throw new BillingError("Não há assinatura para cancelar.");
  try {
    await asaas.cancelSubscription(row.asaas_subscription_id);
  } catch (err) {
    // Already removed in Asaas (for example in its panel): only the local state is left to update.
    if (!(err instanceof AsaasError && err.status === 404)) throw err;
  }
  await store.update(userId, { status: "canceled" }, now);
}

/** The customer's charges in Asaas, newest first; empty before the first "Assinar". */
export async function paymentHistory(args: { store: BillingStore; asaas: AsaasClient; userId: string }): Promise<PaymentEntry[]> {
  const row = await args.store.get(args.userId);
  if (!row?.asaas_customer_id) return [];
  const payments = await args.asaas.listCustomerPayments(row.asaas_customer_id);
  return payments
    .filter((p) => !p.deleted)
    .map((p) => ({
      id: p.id,
      dueDate: p.dueDate,
      paidOn: p.clientPaymentDate ?? p.paymentDate,
      cents: valueToCents(p.value),
      status: p.status,
      method: p.billingType,
      description: p.description,
      invoiceUrl: p.invoiceUrl,
      receiptUrl: p.transactionReceiptUrl,
    }))
    .sort((a, b) => (a.dueDate < b.dueDate ? 1 : a.dueDate > b.dueDate ? -1 : 0));
}

async function createCustomer(store: BillingStore, asaas: AsaasClient, userId: string, cpf: string, now: Date): Promise<string> {
  if (!isValidCpf(cpf)) throw new BillingError("Informe um CPF válido.");
  const user = await store.user(userId);
  if (!user) throw new BillingError("Usuário não encontrado. Entre de novo.");
  const customer = await asaas.findOrCreateCustomer({ name: user.name?.trim() || user.email, email: user.email, cpfCnpj: cpfDigits(cpf), externalReference: userId });
  await store.update(userId, { asaas_customer_id: customer.id }, now);
  return customer.id;
}

/** The invoice URL of the open charge of a live subscription in the given cycle; null when there is none. */
async function openInvoice(asaas: AsaasClient, subscriptionId: string, cycle: AsaasCycle): Promise<string | null> {
  try {
    const subscription = await asaas.getSubscription(subscriptionId);
    if (subscription.deleted || subscription.status !== "ACTIVE" || subscription.cycle !== cycle) return null;
  } catch (err) {
    if (err instanceof AsaasError && err.status === 404) return null;
    throw err;
  }
  return firstOpenInvoice(asaas, subscriptionId);
}

async function firstOpenInvoice(asaas: AsaasClient, subscriptionId: string): Promise<string | null> {
  const payments = await asaas.listSubscriptionPayments(subscriptionId);
  return payments.find((p) => !p.deleted && OPEN.includes(p.status) && p.invoiceUrl)?.invoiceUrl ?? null;
}
