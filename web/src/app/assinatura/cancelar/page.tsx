import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { todayIso } from "@/domain/dates";
import { CancelDone } from "@/features/billing/CancelDone";
import { CancelView } from "@/features/billing/CancelView";
import { lastFullDay } from "@/features/billing/cancel";
import { readBilling } from "@/server/api/billing";
import { withApi } from "@/server/api/page";
import { leaveIfDemo } from "@/server/demo-session";
import { pageUser } from "@/server/session";

export const metadata: Metadata = { title: "Cancelar assinatura" };

/** The goodbye, on a screen of its own. After the cancellation the same address says it is done, also when it is reloaded. */
export default withApi(async function CancelSubscriptionPage() {
  await leaveIfDemo();
  await pageUser();
  const overview = await readBilling();
  // A server that does not charge (self-hosted) has nothing to cancel.
  if (!overview) notFound();
  const until = lastFullDay(overview, todayIso());
  if (overview.canCancel) return <CancelView until={until} />;
  if (overview.status === "canceled") return <CancelDone until={until} />;
  redirect("/assinatura");
});
