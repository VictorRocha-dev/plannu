import type { BillingOverview } from "@/server/api/billing";

// What /assinatura/sucesso says. It celebrates only when the subscription is really active (the API saw the payment), never
// because the person came back from the payment page.

/** `scheduled`: a canceled person who still had paid days subscribed again by card, which is charged only when those days end. */
export type SuccessState = "active" | "scheduled" | "confirming" | "late";

/** How often the screen asks again while the payment is not confirmed, and how many times before it stops insisting. */
export const POLL_EVERY_MS = 3000;
export const POLL_LIMIT = 40;

/** Subscribed again before the paid days ended: nothing to pay now, the card is charged on the day they end. */
export const renewalScheduled = (o: Pick<BillingOverview, "status" | "access" | "canCancel" | "pending" | "method">): boolean =>
  o.status === "canceled" && o.access === "full" && o.canCancel && o.pending === null && o.method === "credit_card";

export function successState(overview: Pick<BillingOverview, "status" | "access" | "canCancel" | "pending" | "method">, polls: number): SuccessState {
  if (overview.status === "active") return "active";
  if (renewalScheduled(overview)) return "scheduled";
  return polls >= POLL_LIMIT ? "late" : "confirming";
}
