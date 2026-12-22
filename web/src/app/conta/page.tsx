import type { Metadata } from "next";
import { Page } from "@/components/layout/Page";
import { AccountView } from "@/features/account/AccountView";
import { authBypassed } from "@/server/auth-mode";
import { currentAccount, pageUser } from "@/server/session";

export const metadata: Metadata = { title: "Minha conta" };

export default async function AccountPage() {
  await pageUser();
  const account = await currentAccount();
  return (
    <Page title="Minha conta" description="Seus dados de acesso, a cópia dos seus dados e a exclusão da conta.">
      <AccountView profile={{ name: account.name, email: account.email, image: account.image, owner: account.owner, local: authBypassed() }} />
    </Page>
  );
}
