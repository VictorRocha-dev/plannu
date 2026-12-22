import { monthLabel } from "@/domain/dates";
import { formatAmount } from "@/domain/money";
import type { CommitmentMonth } from "@/domain/report-insights";
import { cx } from "@/lib/cx";
import { Money, Moved } from "./FlowTable";
import { COMMITMENT_MARKS } from "./series";
import { reportRowTitleClasses, reportTableClasses, reportTableHeadClasses, reportTableRowClasses } from "./styles";

const percent = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 0 });

/** Part of the month's income already taken. */
const committedShare = ({ total, income }: CommitmentMonth) => (income > 0 ? percent.format(total / income) : "--");

/** Values of the chart by month, against the income already entered: a table, or a list on narrow screens. */
export function CommitmentTable({ months }: { months: CommitmentMonth[] }) {
  return (
    <>
      <table className={cx(reportTableClasses, "max-lg:hidden")}>
        <thead>
          <tr className={reportTableHeadClasses}>
            <th scope="col" className="rounded-l-xl text-left!">
              Mês
            </th>
            <th scope="col">Parcelas</th>
            <th scope="col">Fixas</th>
            <th scope="col">Total</th>
            <th scope="col">Receitas lançadas</th>
            <th scope="col" className="rounded-r-xl">
              Comprometido
            </th>
          </tr>
        </thead>
        <tbody>
          {months.map((m) => (
            <tr key={m.month} className={reportTableRowClasses}>
              <th scope="row" className={reportRowTitleClasses}>
                {monthLabel(m.month)}
              </th>
              <Money cents={m.installments} />
              <Money cents={m.fixed} />
              <Money cents={m.total} tone="balance" />
              <Money cents={m.income} />
              <td className={cx("num border-b border-line px-4 text-right font-medium", m.income > 0 ? "text-ink" : "text-ink-subtle")}>{committedShare(m)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <CommitmentList months={months} />
    </>
  );
}

function CommitmentList({ months }: { months: CommitmentMonth[] }) {
  return (
    <div className="mt-8 lg:hidden print:hidden">
      <p aria-hidden="true" className="flex justify-between rounded-xl bg-surface-muted px-3.5 py-2.5 text-[14px] font-medium text-ink-muted">
        <span>Mês</span>
        <span>Total</span>
      </p>
      <ul className="divide-y divide-line">
        {months.map((m) => (
          <li key={m.month} className="num px-3.5 py-3">
            <p className="flex justify-between gap-3 text-[15px]">
              <span className="font-medium text-ink">{monthLabel(m.month)}</span>
              <span className={cx("font-semibold", m.total ? "text-ink" : "text-ink-subtle")}>
                <span className="sr-only">Total </span>
                {formatAmount(m.total)}
              </span>
            </p>
            <dl className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[14px]">
              <Moved label="Parcelas" mark={COMMITMENT_MARKS.installments} cents={m.installments} />
              <Moved label="Fixas" mark={COMMITMENT_MARKS.fixed} cents={m.fixed} />
            </dl>
            <dl className="mt-1 flex flex-wrap justify-between gap-x-4 gap-y-1 text-[14px] text-ink-muted">
              <div className="flex gap-1.5">
                <dt>Receitas<span className="max-sm:sr-only"> lançadas</span></dt>
                <dd>{formatAmount(m.income)}</dd>
              </div>
              <div className="flex gap-1.5">
                <dt>Comprometido</dt>
                <dd className="font-medium text-ink">{committedShare(m)}</dd>
              </div>
            </dl>
          </li>
        ))}
      </ul>
    </div>
  );
}
