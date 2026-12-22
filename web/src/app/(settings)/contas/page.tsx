import type { Metadata } from "next";
import { AccountsView } from "@/features/accounts/AccountsView";
import { listAccounts } from "@/server/repo";
import { pageUser } from "@/server/session";

export const metadata: Metadata = { title: "Contas" };

export default async function AccountsPage() {
  await pageUser();
  return <AccountsView accounts={await listAccounts({ includeArchived: true })} />;
}
