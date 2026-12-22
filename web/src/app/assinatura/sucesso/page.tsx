import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SuccessView } from "@/features/billing/SuccessView";
import { pageBilling } from "@/server/billing/runtime";
import { overviewOf } from "@/server/billing/service";

export const metadata: Metadata = { title: "Assinatura" };

/** Where the payment page sends the person back to. The status is read again on every refresh of the client. */
export default async function SubscriptionSuccessPage() {
  const { store, userId } = await pageBilling();
  const overview = await overviewOf(store, userId, new Date());
  // Only the local owner with the login off has no subscription row: there is nothing to confirm.
  if (!overview) redirect("/assinatura");
  return <SuccessView status={overview.status} />;
}
