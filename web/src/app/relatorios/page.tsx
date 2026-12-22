import type { Metadata } from "next";
import { monthOf, todayIso } from "@/domain/dates";
import { AccountPicker } from "@/features/reports/AccountPicker";
import { CategoryReport } from "@/features/reports/CategoryReport";
import { CommitmentReport } from "@/features/reports/CommitmentReport";
import { CompareReport } from "@/features/reports/CompareReport";
import { FlowReport } from "@/features/reports/FlowReport";
import { ReportsView } from "@/features/reports/ReportsView";
import { TagReport } from "@/features/reports/TagReport";
import { BASIS, GRANULARITY, parseReportQuery, type ReportQuery, type SearchParams } from "@/features/reports/query";
import { listAccounts, listCards } from "@/server/api/accounts";
import { listCategories } from "@/server/api/catalog";
import { withApi } from "@/server/api/page";
import { cashFlowRows, categoryReport, categorySeries, commitmentsReport, comparisonReport, tagReport } from "@/server/api/reports";
import { pageUser } from "@/server/session";

export const metadata: Metadata = { title: "Relatórios" };

export default withApi(async function ReportsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await pageUser();
  const query = parseReportQuery(await searchParams);
  return <ReportsView query={query}>{await reportContent(query)}</ReportsView>;
});

function reportContent(query: ReportQuery) {
  if (query.tab === "fluxo") return flowReport(query);
  if (query.tab === "compromissos") return commitmentReport(query);
  if (query.tab === "comparar") return compareReport(query);
  if (query.tab === "contas") return accountReport(query);
  if (query.tab === "tags") return categoryTags(query);
  return categoryContent(query);
}

async function categoryContent(query: ReportQuery) {
  const originIds = (prefix: string) => query.origins.filter((o) => o.startsWith(prefix)).map((o) => o.slice(1));
  const args = {
    month: query.month,
    basis: BASIS[query.basis],
    categories: query.categories,
    accounts: originIds("a"),
    cards: originIds("c"),
    paid: query.status ? query.status === "pago" : undefined,
  };
  if (query.view === "linhas") return <CategoryReport query={query} lines={await categorySeries({ ...args, period: GRANULARITY[query.period] })} />;
  return <CategoryReport query={query} sections={await categoryReport(args)} />;
}

async function categoryTags(query: ReportQuery) {
  const { sections, sharedTags } = await tagReport({ month: query.month, basis: BASIS[query.basis] });
  return <TagReport query={query} sections={sections} sharedTags={sharedTags} />;
}

async function flowReport(query: ReportQuery) {
  const rows = await cashFlowRows({ month: query.month, period: GRANULARITY[query.period], includeUnpaid: query.includeUnpaid });
  return <FlowReport query={query} rows={rows} />;
}

async function commitmentReport(query: ReportQuery) {
  const all = { includeArchived: true };
  const [data, categories, accounts, cards] = await Promise.all([commitmentsReport(query.month), listCategories(all), listAccounts(all), listCards(all)]);
  return <CommitmentReport data={data} categories={categories} accounts={accounts} cards={cards} />;
}

async function compareReport(query: ReportQuery) {
  const today = todayIso();
  const { first, second } = query;
  if (!first || !second) return <CompareReport query={query} currentMonth={monthOf(today)} result={null} />;
  const result = await comparisonReport({ first, second, basis: BASIS[query.basis], wholeMonth: query.wholeMonth });
  return <CompareReport query={query} currentMonth={monthOf(today)} result={result} />;
}

async function accountReport(query: ReportQuery) {
  const accounts = await listAccounts({ includeArchived: true });
  const account = accounts.find((a) => a.id === query.account);
  if (!account) return <AccountPicker query={query} accounts={accounts.filter((a) => !a.archived)} />;
  const rows = await cashFlowRows({ month: query.month, period: GRANULARITY[query.period], account: account.id, includeUnpaid: query.includeUnpaid });
  return <FlowReport query={query} account={account} rows={rows} />;
}
