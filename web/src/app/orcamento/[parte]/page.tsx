import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { todayIso } from "@/domain/dates";
import { monthFromSearch, placeFromSlug } from "@/features/budget/links";
import { PartView } from "@/features/budget/PartView";
import { budgetTransactions, readBudgetMonth } from "@/server/api/budget";
import { orNull } from "@/server/api/http";
import { withApi } from "@/server/api/page";
import { pageUser } from "@/server/session";

export const metadata: Metadata = { title: "Orçamento" };

type Props = { params: Promise<{ parte: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export default withApi(async function BudgetPartPage({ params, searchParams }: Props) {
  await pageUser();
  const place = placeFromSlug((await params).parte);
  if (place === undefined) notFound();
  const today = todayIso();
  const month = monthFromSearch((await searchParams).mes, today);
  const [budget, rows] = await Promise.all([readBudgetMonth(month), orNull(() => budgetTransactions(month, place))]);
  // Without a budget there are no parts yet: its page has the way to create one.
  if (!budget) redirect("/orcamento");
  if (place !== null && place !== "free" && !budget.parts.some((p) => p.id === place)) notFound();
  return <PartView budget={budget} place={place} rows={rows ?? []} today={today} />;
});
