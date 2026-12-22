import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AccountDetailView } from "@/features/accounts/AccountDetailView";
import { addMonthsToDate, todayIso } from "@/domain/dates";
import { getAccount, listTransactions } from "@/server/repo";
import { pageUser } from "@/server/session";

export const metadata: Metadata = { title: "Conta" };

export default async function AccountPage({ params }: { params: Promise<{ id: string }> }) {
  await pageUser();
  const account = await getAccount(Number((await params).id));
  if (!account) notFound();
  const today = todayIso();
  const recent = await listTransactions({ start: addMonthsToDate(today, -6), end: today, accounts: [account.id] });
  return <AccountDetailView account={account} recent={recent.slice(0, 12)} />;
}
