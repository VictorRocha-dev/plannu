import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AccountDetailView } from "@/features/accounts/AccountDetailView";
import { addMonthsToDate, todayIso } from "@/domain/dates";
import { isId } from "@/domain/ids";
import { getAccount } from "@/server/api/accounts";
import { withApi } from "@/server/api/page";
import { listTransactions } from "@/server/api/transactions";
import { pageUser } from "@/server/session";

export const metadata: Metadata = { title: "Conta" };

export default withApi(async function AccountPage({ params }: { params: Promise<{ id: string }> }) {
  await pageUser();
  const { id } = await params;
  if (!isId(id)) notFound();
  const account = await getAccount(id);
  if (!account) notFound();
  const today = todayIso();
  const recent = await listTransactions({ start: addMonthsToDate(today, -6), end: today, accounts: [account.id] });
  return <AccountDetailView account={account} recent={recent.slice(0, 12)} />;
});
