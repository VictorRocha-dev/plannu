import type { Metadata } from "next";
import { AccountsView } from "@/features/accounts/AccountsView";
import { listAccounts } from "@/server/api/accounts";
import { withApi } from "@/server/api/page";
import { pageUser } from "@/server/session";

export const metadata: Metadata = { title: "Contas" };

export default withApi(async function AccountsPage() {
  await pageUser();
  return <AccountsView accounts={await listAccounts({ includeArchived: true })} />;
});
