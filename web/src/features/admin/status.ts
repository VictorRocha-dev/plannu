import type { SubscriptionStatus } from "@/server/api/billing";

/** How a subscription status reads in the panel (the owner's words, not the customer's). */
export const STATUS_LABEL: Record<SubscriptionStatus, { label: string; tone: "accent" | "success" | "signal" | "neutral" }> = {
  none: { label: "Sem assinatura", tone: "neutral" },
  active: { label: "Ativa", tone: "success" },
  past_due: { label: "Atrasada", tone: "signal" },
  canceled: { label: "Cancelada", tone: "neutral" },
  expired: { label: "Expirada", tone: "neutral" },
  comp: { label: "Cortesia", tone: "accent" },
};

export const PLAN_LABEL = { monthly: "Mensal", yearly: "Anual" } as const;
