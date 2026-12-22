import type { Metadata } from "next";
import { sourceUrl } from "@/config/public-links";
import { formatBRL } from "@/domain/money";
import { PricingView } from "@/features/billing/PricingView";
import { PLANS, PRODUCT_NAME, TRIAL_DAYS } from "@/features/billing/pricing";

export const metadata: Metadata = {
  title: "Preços",
  description: `${PRODUCT_NAME}: código aberto. No nosso servidor, ${TRIAL_DAYS} dias grátis e depois ${formatBRL(PLANS.monthly.chargeCents)} por mês. No seu servidor, grátis.`,
};

/** Public page (the proxy must let it through without a session). */
export default function PricingPage() {
  return <PricingView sourceUrl={sourceUrl()} />;
}
