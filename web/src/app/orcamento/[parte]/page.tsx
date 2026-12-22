import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { todayIso } from "@/domain/dates";
import { monthFromSearch, placeFromSlug } from "@/features/budget/links";
import { PartView } from "@/features/budget/PartView";
import { withAttachmentCounts } from "@/server/attachments";
import { budgetTransactions, readBudgetMonth } from "@/server/budget";
import { getQ } from "@/server/db";
import { pageUser } from "@/server/session";

export const metadata: Metadata = { title: "Orçamento" };

type Props = { params: Promise<{ parte: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function BudgetPartPage({ params, searchParams }: Props) {
  await pageUser();
  const place = placeFromSlug((await params).parte);
  if (place === undefined) notFound();
  const today = todayIso();
  const month = monthFromSearch((await searchParams).mes, today);
  const q = await getQ();
  const budget = await readBudgetMonth(q, month);
  // Without a budget there are no parts yet: its page has the way to create one.
  if (!budget) redirect("/orcamento");
  if (typeof place === "number" && !budget.parts.some((p) => p.id === place)) notFound();
  const rows = await withAttachmentCounts(q, await budgetTransactions(q, month, place));
  return <PartView budget={budget} place={place} rows={rows} today={today} />;
}
