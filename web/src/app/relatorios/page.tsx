import type { Metadata } from "next";
import { addMonths, monthOf, todayIso, type YearMonth } from "@/domain/dates";
import { AVERAGE_MONTHS, commitments, comparableDay, compareMonths } from "@/domain/report-insights";
import { categorySection, flowRows, hasSharedTags, monthRange, periodsFor, sectionSeries, tagSection } from "@/domain/reports";
import { AccountPicker } from "@/features/reports/AccountPicker";
import { CategoryReport } from "@/features/reports/CategoryReport";
import { CommitmentReport } from "@/features/reports/CommitmentReport";
import { CompareReport } from "@/features/reports/CompareReport";
import { FlowReport } from "@/features/reports/FlowReport";
import { ReportsView } from "@/features/reports/ReportsView";
import { TagReport } from "@/features/reports/TagReport";
import { BASIS, GRANULARITY, parseReportQuery, type ReportQuery, type SearchParams } from "@/features/reports/query";
import { listAccounts, listCards, listCategories, listTags } from "@/server/repo";
import { billKey, cashFlow, openBillKeys, reportRows } from "@/server/reports";
import { pageUser } from "@/server/session";

export const metadata: Metadata = { title: "Relatórios" };

export default async function ReportsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await pageUser();
  const query = parseReportQuery(await searchParams);
  return <ReportsView query={query}>{await reportContent(query)}</ReportsView>;
}

function reportContent(query: ReportQuery) {
  if (query.tab === "fluxo") return flowReport(query);
  if (query.tab === "compromissos") return commitmentReport(query);
  if (query.tab === "comparar") return compareReport(query);
  if (query.tab === "contas") return accountReport(query);
  if (query.tab === "tags") return tagReport(query);
  return categoryReport(query);
}

async function categoryReport(query: ReportQuery) {
  const lines = query.view === "linhas";
  const periods = periodsFor(lines ? GRANULARITY[query.period] : "daily", query.month);
  const originIds = (prefix: string) => query.origins.filter((o) => o.startsWith(prefix)).map((o) => Number(o.slice(1)));
  const [rows, categories] = await Promise.all([
    reportRows({
      ...monthRange(periods),
      basis: BASIS[query.basis],
      categories: query.categories,
      accounts: originIds("a"),
      cards: originIds("c"),
      paid: query.status ? query.status === "pago" : undefined,
    }),
    listCategories({ includeArchived: true }),
  ]);
  const sections = [categorySection(rows, categories, "expense"), categorySection(rows, categories, "income")];
  if (lines) return <CategoryReport query={query} lines={{ periods, sections: sections.map((s) => sectionSeries(s, periods)) }} />;
  return <CategoryReport query={query} sections={sections} />;
}

async function tagReport(query: ReportQuery) {
  const [rows, tags] = await Promise.all([reportRows({ from: query.month, to: query.month, basis: BASIS[query.basis] }), listTags()]);
  return <TagReport query={query} sections={[tagSection(rows, tags, "expense"), tagSection(rows, tags, "income")]} sharedTags={hasSharedTags(rows)} />;
}

async function flowReport(query: ReportQuery, account?: number) {
  const periods = periodsFor(GRANULARITY[query.period], query.month);
  const { opening, movements } = await cashFlow({ ...monthRange(periods), account, includeUnpaid: query.includeUnpaid });
  return <FlowReport query={query} rows={flowRows(movements, periods, opening)} />;
}

async function commitmentReport(query: ReportQuery) {
  const all = { includeArchived: true };
  const [rows, open, categories, accounts, cards] = await Promise.all([reportRows({ from: query.month, to: "9999-12", basis: "invoice" }), openBillKeys(), listCategories(all), listAccounts(all), listCards(all)]);
  return <CommitmentReport data={commitments(rows, query.month, 12, (r) => (r.card_id === null ? r.paid === 1 : !open.has(billKey(r.card_id, r.invoice_month))))} categories={categories} accounts={accounts} cards={cards} />;
}

async function compareReport(query: ReportQuery) {
  const today = todayIso();
  const { first, second } = query;
  if (!first || !second) return <CompareReport query={query} currentMonth={monthOf(today)} result={null} />;
  const average = first === "media";
  const monthRows = (from: YearMonth, to: YearMonth) => reportRows({ from, to, basis: BASIS[query.basis] });
  const [before, now, categories] = await Promise.all([
    average ? monthRows(addMonths(second, -AVERAGE_MONTHS), addMonths(second, -1)) : monthRows(first, first),
    monthRows(second, second),
    listCategories({ includeArchived: true }),
  ]);
  const rows = [...before, ...now];
  const day = comparableDay(second, today) ?? (average ? null : comparableDay(first, today));
  const args = { month: second, with: average ? ("average" as const) : first, untilDay: query.wholeMonth ? null : day };
  const result = { first, second, day, expenses: compareMonths(rows, categories, "expense", args), incomes: compareMonths(rows, categories, "income", args) };
  return <CompareReport query={query} currentMonth={monthOf(today)} result={result} />;
}

async function accountReport(query: ReportQuery) {
  const accounts = await listAccounts({ includeArchived: true });
  const account = accounts.find((a) => a.id === query.account);
  if (!account) return <AccountPicker query={query} accounts={accounts.filter((a) => !a.archived)} />;
  const periods = periodsFor(GRANULARITY[query.period], query.month);
  const { opening, movements } = await cashFlow({ ...monthRange(periods), account: account.id, includeUnpaid: query.includeUnpaid });
  return <FlowReport query={query} account={account} rows={flowRows(movements, periods, opening)} />;
}
