import { monthLabel, type YearMonth } from "@/domain/dates";
import type { ComparisonSection } from "@/domain/report-insights";
import { ComparisonList } from "./ComparisonList";
import { BasisMenu, PrintButton, QueryToggle } from "./controls";
import { EmptyReport, ListArt } from "./EmptyReport";
import { MonthCards } from "./MonthCards";
import { reportHref, type ReportQuery } from "./query";
import { COMPARE_MARKS } from "./series";
import { reportTitleClasses } from "./styles";
import { Summary } from "./Summary";

/** `day` is today's, when one of the months is still running. */
export type CompareResult = { first: YearMonth | "media"; second: YearMonth; day: number | null; expenses: ComparisonSection; incomes: ComparisonSection };

/** Two months of the user's choice side by side; `result` is null until both are chosen. */
export function CompareReport({ query, currentMonth, result }: { query: ReportQuery; currentMonth: YearMonth; result: CompareResult | null }) {
  return (
    <>
      <div className="flex items-center justify-between gap-4">
        <h2 className={reportTitleClasses}>Comparar meses</h2>
        <div className="print:hidden">
          <PrintButton disabled={!result} />
        </div>
      </div>
      <div className="mt-5">
        <MonthCards query={query} currentMonth={currentMonth} />
      </div>
      {result ? <CompareBody query={query} result={result} /> : null}
    </>
  );
}

function CompareBody({ query, result }: { query: ReportQuery; result: CompareResult }) {
  const { day, expenses, incomes } = result;
  const filled = [expenses, incomes].filter((s) => s.up.length + s.down.length + s.same.length > 0);
  const beforeName = result.first === "media" ? "Média" : monthLabel(result.first);
  return (
    <>
      <div className="mt-5">
        <BasisMenu query={query} />
      </div>
      <div className="mt-6 mb-9 flex flex-wrap items-end justify-between gap-x-8 gap-y-5">
        <Summary
          items={[
            { label: `Despesas, ${beforeName}`, cents: expenses.before, mark: COMPARE_MARKS.before },
            { label: `Despesas, ${monthLabel(result.second)}`, cents: expenses.now, mark: COMPARE_MARKS.now },
            { label: "Diferença", cents: expenses.diff, signed: true, tone: expenses.diff > 0 ? "danger" : expenses.diff < 0 ? "success" : undefined },
          ]}
        />
        {day === null ? null : (
          <>
            <QueryToggle checked={!query.wholeMonth} href={reportHref(query, { wholeMonth: !query.wholeMonth })}>
              Comparar só até o dia {day}
            </QueryToggle>
            {query.wholeMonth ? null : <p className="hidden text-[14px] text-ink-muted print:block">Comparação só até o dia {day}</p>}
          </>
        )}
      </div>
      {filled.length ? (
        <ComparisonList sections={filled} beforeName={beforeName} />
      ) : (
        <div className="pt-5 pb-12">
          <EmptyReport art={ListArt} title="Nenhum lançamento para comparar" description="Escolha outros meses ou adicione lançamentos para visualizar seu relatório" />
        </div>
      )}
    </>
  );
}
