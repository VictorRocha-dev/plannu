import type { Metadata } from "next";
import { firstDay, lastDay, monthOf, todayIso } from "@/domain/dates";
import { listedTransactions } from "@/features/transactions/totals";
import { TransactionsView } from "@/features/transactions/TransactionsView";
import { getQ } from "@/server/db";
import { dailyBalances, readPreferences } from "@/server/preferences";
import { listTransactions } from "@/server/repo";
import { pageUser } from "@/server/session";

export const metadata: Metadata = { title: "Lançamentos" };

type Search = Record<string, string | string[] | undefined>;
const list = (v: string | string[] | undefined) => (typeof v === "string" && v ? v.split(",") : []);

export default async function TransactionsPage({ searchParams }: { searchParams: Promise<Search> }) {
  await pageUser();
  const sp = await searchParams;
  const month = typeof sp.mes === "string" && /^\d{4}-\d{2}$/.test(sp.mes) ? sp.mes : monthOf(todayIso());
  const origin = list(sp.origem);
  const filters = {
    origin,
    types: list(sp.tipo) as ("expense" | "income" | "transfer")[],
    categories: list(sp.cat).map(Number),
    tags: list(sp.tag).map(Number),
    search: typeof sp.q === "string" ? sp.q : "",
  };
  const q = await getQ();
  const preferences = await readPreferences(q);
  const rows = await listTransactions({
    start: firstDay(month),
    end: lastDay(month),
    accounts: origin.filter((o) => o.startsWith("a")).map((o) => Number(o.slice(1))),
    cards: origin.filter((o) => o.startsWith("c")).map((o) => Number(o.slice(1))),
    types: filters.types,
    categories: filters.categories,
    tags: filters.tags,
    search: filters.search,
  });
  const balances = preferences.dailyBalance ? await dailyBalances(q, firstDay(month), lastDay(month)) : null;
  return <TransactionsView month={month} rows={listedTransactions(rows, origin)} filters={filters} today={todayIso()} order={preferences.transactionsOrder} balances={balances} />;
}
