"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/server/api/action";
import { UnauthorizedError } from "@/server/session";
import { isPlanId, type PlanId } from "@/features/billing/pricing";
import { AsaasError } from "./asaas";
import { billingAsaas, currentBilling } from "./runtime";
import { BillingError, cancelSubscription, startCheckout } from "./service";

// Actions of /assinatura. They answer { error } in pt-BR instead of throwing; the CPF never reaches a log.

const ASAAS_DOWN = "Não foi possível falar com o Asaas agora. Tente de novo em instantes.";

function failure(err: unknown, fallback: string): ActionResult<never> {
  if (err instanceof BillingError || err instanceof UnauthorizedError) return { ok: false, error: err.message };
  if (err instanceof AsaasError) {
    console.error(`Billing: ${err.kind} ${err.status ?? ""} ${err.codes.join(",")} ${err.message}`);
    return { ok: false, error: err.kind === "config" ? "Pagamentos indisponíveis no momento." : ASAAS_DOWN };
  }
  console.error("Billing:", err instanceof Error ? err.message : err);
  return { ok: false, error: fallback };
}

/** "Assinar": answers the Asaas invoice URL to send the user to. */
export async function subscribeAction(plan: PlanId, cpf: string | null): Promise<ActionResult<{ url: string }>> {
  if (!isPlanId(plan)) return { ok: false, error: "Escolha o plano mensal ou o anual." };
  try {
    const { store, userId } = await currentBilling();
    const data = await startCheckout({ store, asaas: billingAsaas(), userId, plan, cpf, now: new Date() });
    revalidatePath("/assinatura");
    return { ok: true, data };
  } catch (err) {
    return failure(err, "Não foi possível iniciar a assinatura. Tente de novo.");
  }
}

/** "Cancelar assinatura". */
export async function cancelSubscriptionAction(): Promise<ActionResult> {
  try {
    const { store, userId } = await currentBilling();
    await cancelSubscription({ store, asaas: billingAsaas(), userId, now: new Date() });
    revalidatePath("/", "layout");
    return { ok: true, data: null };
  } catch (err) {
    return failure(err, "Não foi possível cancelar. Tente de novo.");
  }
}
