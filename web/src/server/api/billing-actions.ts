"use server";

import { COMMENT_MAX, isCancelReason, type CancelReason } from "@/features/billing/cancel";
import { cpfDigits } from "@/features/billing/cpf";
import { isPlanId, type PlanId } from "@/features/billing/pricing";
import { apiRead, apiWrite, type ActionResult } from "./action";
import { cancelSubscription, changePaymentMethod, changePlan, readBilling, startSubscription, type BillingOverview, type PaymentRequest } from "./billing";

// Actions of the payment screen and of the Assinatura tab. The API validates, talks to Asaas and answers a refused card with a
// message in Portuguese (422 card_refused). The card travels in the body of this one request: nothing here logs, stores or
// returns it, and the screen wipes its fields as soon as the answer arrives.

const UNAVAILABLE = "Pagamentos indisponíveis no momento. Tente de novo em instantes.";

const clean = (request: PaymentRequest): PaymentRequest => ({
  ...request,
  holder: request.holder ? { ...request.holder, cpf: cpfDigits(request.holder.cpf) } : undefined,
  card: request.card ? { ...request.card, number: request.card.number.replace(/\D/g, ""), cvv: request.card.cvv.replace(/\D/g, "") } : undefined,
});

/** "Assinar": Pix, boleto or card. Answers the new overview (ACTIVE at once when the card is approved). */
export async function subscribeAction(plan: PlanId, request: PaymentRequest & { holder: NonNullable<PaymentRequest["holder"]> }): Promise<ActionResult<BillingOverview | null>> {
  if (!isPlanId(plan)) return { ok: false, error: "Escolha um plano para assinar." };
  return apiWrite(() => startSubscription(plan, clean(request) as typeof request), UNAVAILABLE);
}

/** Change the method or the card of the subscription. */
export async function changeMethodAction(request: PaymentRequest): Promise<ActionResult<BillingOverview | null>> {
  return apiWrite(() => changePaymentMethod(clean(request)), UNAVAILABLE);
}

/** Change the plan from the next period on. */
export async function changePlanAction(plan: PlanId): Promise<ActionResult<BillingOverview | null>> {
  if (!isPlanId(plan)) return { ok: false, error: "Escolha um plano." };
  return apiWrite(() => changePlan(plan), "Não foi possível trocar o plano agora. Tente de novo em instantes.");
}

/** "Cancelar assinatura", with what the person wanted to say (optional). An answer that is not one never stops the cancellation. */
export async function cancelSubscriptionAction(said: { reason: CancelReason | null; comment: string }): Promise<ActionResult<BillingOverview | null>> {
  const comment = said.comment.trim().slice(0, COMMENT_MAX) || null;
  return apiWrite(() => cancelSubscription({ reason: isCancelReason(said.reason) ? said.reason : null, comment }), "Não foi possível cancelar agora. Tente de novo em instantes.");
}

/** The screen asks again while a Pix or a boleto waits to be paid (no revalidation: it only reads). */
export async function refreshBillingAction(): Promise<ActionResult<BillingOverview | null>> {
  return apiRead(() => readBilling(), UNAVAILABLE);
}
