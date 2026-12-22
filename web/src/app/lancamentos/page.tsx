import type { Metadata } from "next";
import { firstDay, lastDay, monthOf, todayIso } from "@/domain/dates";
import { idList } from "@/domain/ids";
import { listedTransactions } from "@/features/transactions/totals";
import { TransactionsView } from "@/features/transactions/TransactionsView";
import { withApi } from "@/server/api/page";
import { readPreferences } from "@/server/api/preferences";
import { dailyBalances, listTransactions } from "@/server/api/transactions";
import { pageUser } from "@/server/session";

export const metadata: Metadata = { title: "Lançamentos" };

type Search = Record<string, string | string[] | undefined>;
const list = (v: string | string[] | undefined) => (typeof v === "string" && v ? v.split(",") : []);
const ids = (v: string | string[] | undefined) => idList(typeof v === "string" ? v : undefined);

export default withApi(async function TransactionsPage({ searchParams }: { searchParams: Promise<Search> }) {
  await pageUser();
  const sp = await searchParams;
  const month = typeof sp.mes === "string" && /^\d{4}-\d{2}$/.test(sp.mes) ? sp.mes : monthOf(todayIso());
  // An origin is "a" or "c" and the id; what is not an id is ignored, as a link made by hand may be wrong.
  const origin = list(sp.origem).filter((o) => /^[ac]/.test(o) && ids(o.slice(1)).length === 1);
  const filters = {
    origin,
    types: list(sp.tipo) as ("expense" | "income" | "transfer")[],
    categories: ids(sp.cat),
    tags: ids(sp.tag),
    search: typeof sp.q === "string" ? sp.q : "",
  };
  const [preferences, rows] = await Promise.all([
    readPreferences(),
    listTransactions({
      start: firstDay(month),
      end: lastDay(month),
      accounts: origin.filter((o) => o.startsWith("a")).map((o) => o.slice(1)),
      cards: origin.filter((o) => o.startsWith("c")).map((o) => o.slice(1)),
      types: filters.types,
      categories: filters.categories,
      tags: filters.tags,
      search: filters.search,
    }),
  ]);
  const balances = preferences.dailyBalance ? await dailyBalances(firstDay(month), lastDay(month)) : null;
  return <TransactionsView month={month} rows={listedTransactions(rows, origin)} filters={filters} today={todayIso()} order={preferences.transactionsOrder} balances={balances} />;
});
