import type { Metadata } from "next";
import { Page } from "@/components/layout/Page";
import { AccountView } from "@/features/account/AccountView";
import { deletionInstantFrom } from "@/domain/account";
import { authBypassed } from "@/server/auth-mode";
import { readBilling, showsPlan } from "@/server/api/billing";
import { leaveIfDemo } from "@/server/demo-session";
import { currentAccount, pageUser } from "@/server/session";

export const metadata: Metadata = { title: "Minha conta" };

export default async function AccountPage() {
  await leaveIfDemo();
  await pageUser();
  const [account, overview] = await Promise.all([currentAccount(), readBilling().catch(() => undefined)]);
  const billing = overview === undefined ? true : showsPlan(overview);
  const freeAccess = overview?.courtesy === "granted" ? { until: overview.courtesyEndsOn } : null;
  const protectedAccount = overview?.courtesy === "owner";
  const deletionDate = deletionInstantFrom(new Date());
  return (
    <Page title="Minha conta" description="Seu perfil, a forma de acesso, a cópia dos seus dados e a exclusão da conta.">
      <AccountView profile={{ name: account.name, email: account.email, image: account.image, local: authBypassed() }} billing={billing} freeAccess={freeAccess} protectedAccount={protectedAccount} deletionDate={deletionDate} />
    </Page>
  );
}
