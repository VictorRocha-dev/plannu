import Link from "next/link";
import { InstitutionMark } from "@/components/finance/InstitutionMark";
import { buttonClasses } from "@/components/ui/Button";
import type { FlowRow } from "@/domain/reports";
import type { Account } from "@/domain/types";
import { PeriodTabs, PrintButton, QueryToggle } from "./controls";
import { FlowChart } from "./FlowChart";
import { FlowTable } from "./FlowTable";
import { reportHref, type ReportQuery } from "./query";
import { flowTotals, SERIES_MARKS } from "./series";
import { reportTitleClasses } from "./styles";
import { Summary } from "./Summary";

/** Money in, money out and the running balance: over all accounts, or for one of them. */
export function FlowReport({ query, rows, account }: { query: ReportQuery; rows: FlowRow[]; account?: Account }) {
  // A single total has no balance line ("acumulado").
  const showBalance = query.period !== "acumulado";
  const totals = flowTotals(rows);
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-4">
        {account ? (
          <div className="flex min-w-0 items-center gap-3.5">
            <InstitutionMark institution={account.institution} color={account.color} name={account.name} size={44} />
            <h2 className={reportTitleClasses}>{account.name}</h2>
            <Link href={reportHref(query, { account: null })} scroll={false} className={buttonClasses("secondary", "md", "rounded-xl print:hidden")}>
              Trocar conta
            </Link>
          </div>
        ) : (
          <h2 className={reportTitleClasses}>Entradas x Saídas</h2>
        )}
        <div className="flex items-center gap-2 max-sm:w-full max-sm:justify-between print:hidden">
          <PeriodTabs query={query} />
          <PrintButton />
        </div>
      </div>
      <div className="mt-7 mb-9 flex flex-wrap items-end justify-between gap-x-8 gap-y-5">
        <Summary
          items={[
            { label: "Entradas", cents: totals.income, mark: SERIES_MARKS.income },
            { label: "Saídas", cents: totals.expense, mark: SERIES_MARKS.expense },
            { label: "Resultado", cents: totals.result, signed: true, tone: totals.result > 0 ? "success" : totals.result < 0 ? "danger" : undefined },
            { label: "Saldo no fim", cents: totals.balance, mark: showBalance ? SERIES_MARKS.balance : undefined, tone: totals.balance < 0 ? "danger" : undefined },
          ]}
        />
        <QueryToggle checked={query.includeUnpaid} href={reportHref(query, { includeUnpaid: !query.includeUnpaid })}>
          Considerar movimentações não pagas
        </QueryToggle>
      </div>
      <FlowChart rows={rows} period={query.period} showBalance={showBalance} />
      <FlowTable rows={rows} />
    </>
  );
}
