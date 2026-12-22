import type { Metadata } from "next";
import { todayIso } from "@/domain/dates";
import { BudgetView } from "@/features/budget/BudgetView";
import { monthFromSearch } from "@/features/budget/links";
import { readBudgetMonth, usualIncome } from "@/server/budget";
import { getQ } from "@/server/db";
import { pageUser } from "@/server/session";

export const metadata: Metadata = { title: "Orçamento" };

export default async function BudgetPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await pageUser();
  const today = todayIso();
  const { mes, editar } = await searchParams;
  const month = monthFromSearch(mes, today);
  const q = await getQ();
  const [budget, usual] = await Promise.all([readBudgetMonth(q, month), usualIncome(q, today)]);
  return <BudgetView budget={budget} usual={usual} today={today} editTotal={editar === "valor"} />;
}
