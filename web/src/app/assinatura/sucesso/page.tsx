import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { SuccessView } from "@/features/billing/SuccessView";
import { readBilling } from "@/server/api/billing";
import { withApi } from "@/server/api/page";
import { leaveIfDemo } from "@/server/demo-session";
import { pageUser } from "@/server/session";

export const metadata: Metadata = { title: "Assinatura" };

/** Where the payment page sends the person back to. The status is read again on every refresh of the client. */
export default withApi(async function SubscriptionSuccessPage() {
  await leaveIfDemo();
  await pageUser();
  const overview = await readBilling();
  // A server that does not charge (self-hosted) has nothing to confirm.
  if (!overview) notFound();
  // Someone who never subscribed has nothing to confirm: back to the page where they can.
  if (overview.status === "none" && !overview.awaitingPayment) redirect("/assinatura");
  return <SuccessView status={overview.status} />;
});
