import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { SubscribeFocus } from "@/features/billing/SubscribeFocus";
import { SubscriptionView } from "@/features/billing/SubscriptionView";
import { SettingsFrame } from "@/features/settings/SettingsFrame";
import { demoUrl } from "@/config/public-links";
import { readBilling, readPayments } from "@/server/api/billing";
import { withApi } from "@/server/api/page";
import { leaveIfDemo } from "@/server/demo-session";
import { currentAccount, pageUser } from "@/server/session";

export const metadata: Metadata = { title: "Assinatura" };

export default withApi(async function SubscriptionPage() {
  await leaveIfDemo();
  await pageUser();
  const overview = await readBilling();
  // A server that does not charge (self-hosted) has no subscription to show.
  if (!overview) notFound();
  // An account that never paid has nothing to open yet: a page of its own, without the app menu (the layout hides it).
  // The owner and the people the owner released do not pay: there is no page for them.
  if (overview.courtesy) redirect("/");
  const user = await currentAccount();
  if (overview.status === "none") return <SubscribeFocus overview={overview} holderName={user.name ?? ""} demoHref={demoUrl()} />;

  // The history comes from Asaas: when it is out of reach the page still opens, with a notice in its place.
  const history = overview.hasCustomer ? await readPayments().catch(() => null) : { available: true, payments: [] };
  return (
    <SettingsFrame>
      <SubscriptionView overview={overview} history={history?.payments ?? []} historyUnavailable={history ? !history.available : true} holderName={user.name ?? ""} />
    </SettingsFrame>
  );
});
