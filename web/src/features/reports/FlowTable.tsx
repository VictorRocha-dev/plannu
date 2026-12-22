import { formatAmount } from "@/domain/money";
import type { FlowRow } from "@/domain/reports";
import { cx } from "@/lib/cx";
import { SERIES_MARKS, signedAmount } from "./series";
import { reportRowTitleClasses, reportTableClasses, reportTableHeadClasses, reportTableRowClasses } from "./styles";

type Tone = "plain" | "result" | "balance";

/** Colors only say something where the sign matters: a result up or down, a balance below zero. */
function moneyTone(cents: number, tone: Tone) {
  if (cents === 0) return "text-ink-subtle";
  if (tone === "plain" || (tone === "balance" && cents > 0)) return "text-ink";
  return cents > 0 ? "text-success" : "text-danger";
}

export function Money({ cents, tone = "plain" }: { cents: number; tone?: Tone }) {
  return (
    <td className={cx("num h-[52px] border-b border-line px-4 text-right whitespace-nowrap", tone === "balance" ? "font-semibold" : "font-medium", moneyTone(cents, tone))}>
      {tone === "result" ? signedAmount(cents) : formatAmount(cents)}
    </td>
  );
}

/** Values of the chart by period: a table, or a list on phones. */
export function FlowTable({ rows }: { rows: FlowRow[] }) {
  return (
    <>
      <table className={cx(reportTableClasses, "table-fixed max-sm:hidden")}>
        <thead>
          <tr className={reportTableHeadClasses}>
            <th scope="col" className="w-[26%] rounded-l-xl text-left!">
              Período
            </th>
            <th scope="col">Entradas</th>
            <th scope="col">Saídas</th>
            <th scope="col">Resultado</th>
            <th scope="col" className="rounded-r-xl">
              Saldo
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} className={reportTableRowClasses}>
              <th scope="row" className={reportRowTitleClasses}>
                {r.label}
              </th>
              <Money cents={r.income} />
              <Money cents={r.expense} />
              <Money cents={r.result} tone="result" />
              <Money cents={r.balance} tone="balance" />
            </tr>
          ))}
        </tbody>
      </table>
      <FlowList rows={rows} />
    </>
  );
}

/** Phones: period and balance on one line, what moved on the next. */
function FlowList({ rows }: { rows: FlowRow[] }) {
  return (
    <div className="mt-8 sm:hidden print:hidden">
      <p aria-hidden="true" className="flex justify-between rounded-xl bg-surface-muted px-3.5 py-2.5 text-[14px] font-medium text-ink-muted">
        <span>Período</span>
        <span>Saldo</span>
      </p>
      <ul className="divide-y divide-line">
        {rows.map((r) => (
          <li key={r.key} className="num px-3.5 py-3">
            <p className="flex justify-between gap-3 text-[15px]">
              <span className="font-medium text-ink">{r.label}</span>
              <span className={cx("font-semibold", moneyTone(r.balance, "balance"))}>
                <span className="sr-only">Saldo </span>
                {formatAmount(r.balance)}
              </span>
            </p>
            {r.income || r.expense ? (
              <dl className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[14px]">
                <Moved label="Entradas" mark={SERIES_MARKS.income} cents={r.income} />
                <Moved label="Saídas" mark={SERIES_MARKS.expense} cents={r.expense} />
                <div className="ml-auto">
                  <dt className="sr-only">Resultado</dt>
                  <dd className={cx("font-medium", moneyTone(r.result, "result"))}>{signedAmount(r.result)}</dd>
                </div>
              </dl>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Moved({ label, mark, cents }: { label: string; mark: string; cents: number }) {
  return (
    <div className="flex items-center gap-1.5">
      <dt>
        <span aria-hidden="true" className={cx("block", mark)} />
        <span className="sr-only">{label}</span>
      </dt>
      <dd className={moneyTone(cents, "plain")}>{formatAmount(cents)}</dd>
    </div>
  );
}
