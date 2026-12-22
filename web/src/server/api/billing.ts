import "server-only";
import type { PlanId } from "@/features/billing/pricing";
import { apiFetch } from "../api-client";
import { lower } from "./http";
import type { Schemas } from "./types";

// The hosted plan of the signed-in account, from the Spring API (BillingResponse, PaymentHistoryResponse). The API owns the
// rules (status, access, dates); here they only get the screens' lowercase names.

/** "none": an account that never paid (there is no free trial); it cannot edit until it subscribes. */
export type SubscriptionStatus = "none" | "active" | "past_due" | "canceled" | "expired" | "comp";
export type Access = "full" | "read_only";

export type PayMethod = "pix" | "boleto" | "credit_card";
/** Who gets the plan for free: the owner of the server, someone the owner released by e-mail, or the server's configuration. */
export type Courtesy = "owner" | "granted" | "configuration";

export interface PlanOffer {
  id: PlanId;
  label: string;
  months: number;
  chargeCents: number;
  monthlyCents: number;
  /** How much cheaper than paying the monthly plan for the same months (0 for the monthly one). */
  savingsPercent: number;
}

/** A Pix or a boleto that was asked for and has not been paid yet: reloading the page shows it again. */
export interface PendingPayment {
  id: string;
  method: PayMethod;
  plan: PlanId;
  cents: number;
  dueDate: string;
  status: "waiting" | "in_analysis" | "overdue";
  pix: { qrCodePng: string; copyPaste: string; expiresAt: string } | null;
  boleto: { digitableLine: string; pdfUrl: string } | null;
}

export interface BillingOverview {
  status: SubscriptionStatus;
  access: Access;
  courtesy: Courtesy | null;
  courtesyEndsOn: string | null;
  plan: PlanId | null;
  method: PayMethod | null;
  /** The card of the subscription: only its brand and last four digits are ever known here. */
  card: { brand: string; last4: string } | null;
  /** Last day of the paid period. */
  periodEndsOn: string | null;
  /** The next charge Asaas will make, when the subscription is on. */
  nextCharge: { date: string; cents: number } | null;
  /** A plan change that takes effect from the next period on. */
  nextPlan: PlanId | null;
  /** The CPF was already given (an Asaas customer exists). */
  hasCustomer: boolean;
  canCancel: boolean;
  /** A subscription was made and its first payment has not been seen yet: the success page waits (the API asks Asaas). */
  awaitingPayment: boolean;
  plans: PlanOffer[];
  pending: PendingPayment | null;
}

export interface PaymentEntry {
  id: string;
  dueDate: string;
  paidOn: string | null;
  cents: number;
  /** The Asaas status: PENDING, RECEIVED, OVERDUE... */
  status: string;
  /** The Asaas billing type: PIX, BOLETO, CREDIT_CARD... */
  method: string;
  description: string | null;
  /** The Asaas invoice (pay it, or see it). */
  invoiceUrl: string | null;
  receiptUrl: string | null;
}

export interface PaymentHistory {
  /** false: Asaas could not be asked now. */
  available: boolean;
  payments: PaymentEntry[];
}

/** What GET /billing answers (docs: payments-contract). The generated type has the older subset; new fields are optional here. */
export interface BillingWire {
  enabled: boolean;
  status: string | null;
  access: string;
  courtesy?: string | null;
  courtesyEndsOn?: string | null;
  plan?: string | null;
  method?: string | null;
  card?: { brand: string; last4: string } | null;
  periodEndsOn?: string | null;
  nextCharge?: { date: string; cents: number } | null;
  nextPlan?: string | null;
  hasCustomer?: boolean;
  canCancel?: boolean;
  awaitingPayment?: boolean;
  plans?: { id: string; label: string; months: number; chargeCents: number; monthlyCents: number; savingsPercent?: number }[];
  pendingPayment?: {
    id: string;
    method: string;
    plan: string;
    cents: number;
    dueDate: string;
    status: string;
    pix?: { qrCodePng: string; copyPaste: string; expiresAt: string } | null;
    boleto?: { digitableLine: string; pdfUrl: string } | null;
  } | null;
}

/** The overview of the account, or null when this server does not charge (self-hosted): the screens then hide everything about it. */
export function toOverview(p: BillingWire): BillingOverview | null {
  if (!p.enabled || !p.status) return null;
  const pending = p.pendingPayment;
  return {
    status: lower<SubscriptionStatus>(p.status),
    access: lower<Access>(p.access),
    courtesy: p.courtesy ? lower<Courtesy>(p.courtesy) : null,
    courtesyEndsOn: p.courtesyEndsOn ?? null,
    plan: p.plan ? lower<PlanId>(p.plan) : null,
    method: p.method ? lower<PayMethod>(p.method) : null,
    card: p.card ? { brand: p.card.brand, last4: p.card.last4 } : null,
    periodEndsOn: p.periodEndsOn ?? null,
    nextCharge: p.nextCharge ? { date: p.nextCharge.date, cents: p.nextCharge.cents } : null,
    nextPlan: p.nextPlan ? lower<PlanId>(p.nextPlan) : null,
    hasCustomer: p.hasCustomer ?? false,
    canCancel: p.canCancel ?? false,
    awaitingPayment: p.awaitingPayment ?? false,
    plans: (p.plans ?? []).map((o) => ({ id: lower<PlanId>(o.id), label: o.label, months: o.months, chargeCents: o.chargeCents, monthlyCents: o.monthlyCents, savingsPercent: o.savingsPercent ?? 0 })),
    pending: pending
      ? {
          id: pending.id,
          method: lower<PayMethod>(pending.method),
          plan: lower<PlanId>(pending.plan),
          cents: pending.cents,
          dueDate: pending.dueDate,
          status: lower<PendingPayment["status"]>(pending.status),
          pix: pending.pix ?? null,
          boleto: pending.boleto ?? null,
        }
      : null,
  };
}

/** The Assinatura tab and card exist only where the server charges and the person is not on a free access (the owner, a grant). */
export const showsPlan = (overview: BillingOverview | null): boolean => overview !== null && overview.courtesy === null;

/** GET /billing. Null when billing is off on this server. */
export async function readBilling(): Promise<BillingOverview | null> {
  return toOverview(await apiFetch<BillingWire>("/billing"));
}

/** GET /billing/payments: the charges in Asaas, newest first. */
export async function readPayments(): Promise<PaymentHistory> {
  const { available, payments } = await apiFetch<Schemas["PaymentHistoryResponse"]>("/billing/payments");
  return { available, payments };
}

/** Who pays: the name and CPF Asaas needs to issue the charge (never stored here). */
export interface Holder {
  name: string;
  cpf: string;
  phone?: string;
  postalCode?: string;
  addressNumber?: string;
}

/** The card as the person typed it. It exists only inside one request: this file never keeps, logs or returns it. */
export interface CardInput {
  holderName: string;
  number: string;
  expiryMonth: string;
  expiryYear: string;
  cvv: string;
}

export interface PaymentRequest {
  method: PayMethod;
  holder?: Holder;
  card?: CardInput;
}

const wireMethod = (m: PayMethod) => m.toUpperCase();

const wireBody = ({ method, holder, card }: PaymentRequest) => ({ method: wireMethod(method), ...(holder ? { holder } : {}), ...(card ? { card } : {}) });

/** POST /billing/subscribe: the Pix, the boleto or the card payment in one request; answers the account's new overview. */
export async function startSubscription(plan: PlanId, request: PaymentRequest & { holder: Holder }): Promise<BillingOverview | null> {
  return toOverview(await apiFetch<BillingWire>("/billing/subscribe", { method: "POST", json: { plan: plan.toUpperCase(), ...wireBody(request) } }));
}

/** POST /billing/payment-method: change the method or the card of the subscription. */
export async function changePaymentMethod(request: PaymentRequest): Promise<BillingOverview | null> {
  return toOverview(await apiFetch<BillingWire>("/billing/payment-method", { method: "POST", json: wireBody(request) }));
}

/** POST /billing/plan: the plan from the next period on. */
export async function changePlan(plan: PlanId): Promise<BillingOverview | null> {
  return toOverview(await apiFetch<BillingWire>("/billing/plan", { method: "POST", json: { plan: plan.toUpperCase() } }));
}

/** POST /billing/cancel: no new charges; the paid period stays usable. */
export async function cancelSubscription(): Promise<BillingOverview | null> {
  return toOverview(await apiFetch<BillingWire>("/billing/cancel", { method: "POST" }));
}
