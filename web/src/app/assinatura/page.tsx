import type { Metadata } from "next";
import { Page } from "@/components/layout/Page";
import { EmptyState } from "@/components/ui/EmptyState";
import { SubscriptionView } from "@/features/billing/SubscriptionView";
import { billingAsaas, pageBilling } from "@/server/billing/runtime";
import { overviewOf, paymentHistory, type PaymentEntry } from "@/server/billing/service";

export const metadata: Metadata = { title: "Assinatura" };

export default async function SubscriptionPage() {
  const { store, userId } = await pageBilling();
  const overview = await overviewOf(store, userId, new Date());
  if (!overview) {
    // Only the local owner with the login off has no subscription row.
    return (
      <Page title="Assinatura">
        <EmptyState title="Sem assinatura neste ambiente" description="Com o login desativado, o app não tem cobrança." className="rounded-3xl border border-line bg-surface" />
      </Page>
    );
  }

  let history: PaymentEntry[] = [];
  let historyUnavailable = false;
  if (overview.hasCustomer) {
    try {
      history = await paymentHistory({ store, asaas: billingAsaas(), userId });
    } catch (err) {
      console.error("Billing history:", err instanceof Error ? err.message : err);
      historyUnavailable = true;
    }
  }
  return <SubscriptionView overview={overview} history={history} historyUnavailable={historyUnavailable} />;
}
