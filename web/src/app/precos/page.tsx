import type { Metadata } from "next";
import { PricingView } from "@/features/billing/PricingView";
import { PLANS, PRODUCT_NAME, TRIAL_DAYS } from "@/features/billing/pricing";
import { formatBRL } from "@/domain/money";

export const metadata: Metadata = {
  title: "Preços",
  description: `${PRODUCT_NAME}: ${TRIAL_DAYS} dias grátis, depois ${formatBRL(PLANS.monthly.monthlyCents)}/mês ou ${formatBRL(PLANS.yearly.monthlyCents)}/mês no anual.`,
};

/** Public page (the proxy must let it through without a session). */
export default function PricingPage() {
  return <PricingView />;
}
