import type { BillingOverview } from "@/server/billing/service";

// What /assinatura/sucesso says. It celebrates only when the subscription is really active (the Asaas webhook did its job),
// never because the person came back from the payment page.

export type SuccessState = "active" | "confirming" | "late";

/** How often the screen asks again while the payment is not confirmed, and how many times before it stops insisting. */
export const POLL_EVERY_MS = 3000;
export const POLL_LIMIT = 40;

export function successState(status: BillingOverview["status"], polls: number): SuccessState {
  if (status === "active") return "active";
  return polls >= POLL_LIMIT ? "late" : "confirming";
}
