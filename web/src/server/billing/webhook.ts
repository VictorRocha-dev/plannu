import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { addMonthsToDate, todayIso } from "@/domain/dates";
import { PLANS, planOfCharge, type PlanId } from "@/features/billing/pricing";
import { valueToCents } from "./asaas";
import { laterDay } from "./dates";
import type { BillingStore, SubscriptionPatch, SubscriptionRecord } from "./store";

/**
 * Asaas webhook events (https://docs.asaas.com/docs/receba-eventos-do-asaas-no-seu-endpoint-de-webhook):
 * POST with { id, event, payment | subscription }, delivered at least once, so the event id is the idempotency key.
 */

export interface AsaasEvent {
  id: string;
  event: string;
  dateCreated?: string;
  payment?: { id: string; subscription?: string | null; value?: number; dueDate?: string; status?: string };
  subscription?: { id: string; status?: string };
}

export const HANDLED_EVENTS = [
  "PAYMENT_CONFIRMED",
  "PAYMENT_RECEIVED",
  "PAYMENT_OVERDUE",
  "PAYMENT_REFUNDED",
  "PAYMENT_DELETED",
  "SUBSCRIPTION_DELETED",
  "SUBSCRIPTION_INACTIVATED",
] as const;

/** Constant-time comparison of the `asaas-access-token` header with ASAAS_WEBHOOK_TOKEN (hashes keep the lengths equal). */
export function tokenMatches(received: string | null, expected: string | undefined): boolean {
  if (!received || !expected) return false;
  const digest = (value: string) => createHash("sha256").update(value, "utf8").digest();
  return timingSafeEqual(digest(received), digest(expected));
}

/** Reads the body of a webhook; null when it is not an Asaas event. */
export function parseEvent(body: unknown): AsaasEvent | null {
  if (!body || typeof body !== "object") return null;
  const { id, event } = body as { id?: unknown; event?: unknown };
  if (typeof id !== "string" || !id || typeof event !== "string" || !event) return null;
  return body as AsaasEvent;
}

// Card data and documents never reach the database, even if Asaas sends them.
const SENSITIVE_KEYS = new Set(["creditCard", "creditCardHolderInfo", "creditCardToken", "cpfCnpj", "remoteIp"]);

/** The event as stored in billing_events, without card or document fields. */
export function storedPayload(event: AsaasEvent): string {
  return JSON.stringify(event, (key, value) => (SENSITIVE_KEYS.has(key) ? undefined : value));
}

/**
 * The webhook endpoint: 401 for a wrong token (checked before anything else), 400 for a body that is not an event,
 * 200 once the event is stored and applied (or was already), 500 when that failed, so Asaas delivers it again.
 */
export async function handleWebhookRequest(request: Request, deps: { token: string | undefined; getStore: () => Promise<BillingStore>; now?: () => Date }): Promise<Response> {
  if (!deps.token) console.error("Billing webhook: ASAAS_WEBHOOK_TOKEN is not set; every delivery is refused.");
  if (!tokenMatches(request.headers.get("asaas-access-token"), deps.token)) return Response.json({ error: "Não autorizado." }, { status: 401 });
  let event: AsaasEvent | null = null;
  try {
    event = parseEvent(await request.json());
  } catch {
    event = null;
  }
  if (!event) return Response.json({ error: "Evento inválido." }, { status: 400 });
  try {
    const outcome = await processEvent(await deps.getStore(), event, deps.now?.() ?? new Date());
    return Response.json({ received: true, outcome });
  } catch (err) {
    // Only the event id and type: the payload may carry personal data.
    console.error(`Billing webhook: event ${event.id} (${event.event}) failed:`, err instanceof Error ? err.message : err);
    return Response.json({ error: "Falha ao processar." }, { status: 500 });
  }
}

export type WebhookOutcome = "duplicate" | "applied" | "ignored";

/** Stores the event once and applies it; a failure forgets the event so Asaas' retry is handled again. */
export async function processEvent(store: BillingStore, event: AsaasEvent, now: Date = new Date()): Promise<WebhookOutcome> {
  if (!(await store.recordEvent({ id: event.id, type: event.event, payload: storedPayload(event) }, now))) return "duplicate";
  try {
    return (await applyEvent(store, event, now)) ? "applied" : "ignored";
  } catch (err) {
    await store.forgetEvent(event.id).catch(() => undefined);
    throw err;
  }
}

/** Changes the subscription row an event refers to; false when the event does not concern any row. */
export async function applyEvent(store: BillingStore, event: AsaasEvent, now: Date): Promise<boolean> {
  const asaasSubscriptionId = event.payment?.subscription ?? event.subscription?.id ?? null;
  if (!asaasSubscriptionId) return false; // one-off charges are not ours
  // Matched on the current Asaas subscription only: late events of a replaced subscription change nothing.
  const row = await store.findByAsaasSubscription(asaasSubscriptionId);
  if (!row || row.status === "comp") return false;
  const patch = transition(row, event, now);
  if (!patch) return false;
  await store.update(row.user_id, patch, now);
  return true;
}

/** The state change of one event, or null when it changes nothing. */
export function transition(row: SubscriptionRecord, event: AsaasEvent, now: Date): SubscriptionPatch | null {
  const today = todayIso(now);
  switch (event.event) {
    case "PAYMENT_CONFIRMED":
    case "PAYMENT_RECEIVED": {
      const plan = planOf(event) ?? row.plan ?? "monthly";
      // The period starts on the due date (the trial end when the user subscribed during the trial), so the access
      // follows Asaas' cycle even when the charge is paid early or late.
      const periodEnd = addMonthsToDate(event.payment?.dueDate ?? today, PLANS[plan].months);
      return { status: "active", plan, current_period_end: laterDay(row.current_period_end, periodEnd) };
    }
    case "PAYMENT_OVERDUE": {
      if (row.status === "canceled" || row.status === "expired") return null;
      // An overdue charge of a period already paid (an old one arriving late) does not undo the payment.
      const due = event.payment?.dueDate ?? today;
      if (row.current_period_end && due < row.current_period_end) return null;
      return { status: "past_due" };
    }
    case "PAYMENT_REFUNDED":
      // Refunded (the 7-day refund): the paid access ends today; whatever is left of the trial stays.
      return { status: "canceled", current_period_end: today };
    case "PAYMENT_DELETED":
      // A pending charge removed: nothing is left to pay. A paid period keeps its end; an active plan is left alone
      // (Asaas also deletes pending charges when the subscription goes, and SUBSCRIPTION_DELETED handles that).
      return row.status === "active" ? null : { status: "canceled" };
    case "SUBSCRIPTION_DELETED":
    case "SUBSCRIPTION_INACTIVATED":
      return row.status === "canceled" ? null : { status: "canceled" };
    default:
      return null;
  }
}

const planOf = (event: AsaasEvent): PlanId | null => (typeof event.payment?.value === "number" ? planOfCharge(valueToCents(event.payment.value)) : null);
