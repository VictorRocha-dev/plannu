import { ArrowDownLeftIcon, ArrowUpRightIcon } from "@/components/icons";
import { formatAmount, formatBRL } from "@/domain/money";
import { cx } from "@/lib/cx";
import type { Portfolio } from "@/server/api/investments";
import { useInvestmentsArea } from "../InvestmentsShell";
import { useTween } from "../motion";
import { resultChip } from "../PositionResult";
import { dayRatio } from "../portfolio-view";
import { changeText, changeTone, dayLabel, maskedMoney, maskedSigned, resultShare } from "../text";

/**
 * The top of Início, with no box: what it is all worth today, how much it gained since the buys and today's move, then a soft
 * strip with what went in and what it paid. On entering, every number counts up together.
 */
export function Overview({ portfolio, hidden }: { portfolio: Portfolio; hidden: boolean }) {
  const { today } = useInvestmentsArea();
  const { value_cents: value, cost_cents: cost, result_cents: result, day_cents: day, dividends_12m_cents: dividends } = portfolio;
  const share = resultShare(result, cost);
  const daily = dayRatio(portfolio);
  const Arrow = result < 0 ? ArrowDownLeftIcon : ArrowUpRightIcon;
  const shown = {
    value: useTween(value),
    result: useTween(result),
    day: useTween(day ?? 0),
    cost: useTween(cost),
    dividends: useTween(dividends),
  };

  return (
    <section aria-labelledby="investments-total" className="flex flex-col gap-5 px-1 pt-1 lg:flex-row lg:items-end lg:justify-between lg:gap-10">
      <div className="min-w-0">
        <h2 id="investments-total" className="text-[16px] font-medium text-ink-muted">
          Total investido hoje
        </h2>
        {/* The full value for screen readers at once; the counting is only for the eyes. */}
        <p className="sr-only">{hidden ? "Valor escondido" : formatBRL(value)}</p>
        <p aria-hidden="true" className="num mt-1 text-[42px] leading-[50px] font-bold tracking-[-0.03em] text-ink sm:text-[60px] sm:leading-[68px]">
          <span className="mr-2 align-[0.6em] text-[0.34em] font-semibold tracking-normal text-ink-muted">R$</span>
          {hidden ? "•••••" : formatAmount(shown.value)}
        </p>
        <p className="num mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[16px] leading-6">
          {result === 0 ? (
            <span className="text-ink-muted">Nem ganho nem perda desde a compra</span>
          ) : (
            <>
              {share !== null ? (
                <span className={cx("inline-flex items-center gap-0.5 rounded-full py-0.5 pr-2.5 pl-1.5 font-semibold", resultChip(result))}>
                  <Arrow aria-hidden="true" className="size-4.5" />
                  {changeText(share)}
                </span>
              ) : null}
              <span className={cx("font-semibold", changeTone(result))}>{maskedSigned(shown.result, hidden)}</span>
              <span className="text-ink-muted">desde a compra</span>
            </>
          )}
        </p>
        {day !== null ? (
          <p className="num mt-1 text-[15px] leading-6 text-ink-muted">
            {dayLabel(portfolio, today)}{" "}
            <span className={cx("font-semibold", changeTone(day))}>{maskedSigned(shown.day, hidden)}</span>
            {daily !== null && changeText(daily) !== "0,00%" ? <span> ({changeText(daily)})</span> : null}
          </p>
        ) : null}
      </div>

      {/* What went in, and what it paid back: a soft strip, so the two read as the second level of the page. */}
      <dl className="num grid shrink-0 grid-cols-2 rounded-2xl bg-surface-muted px-4 py-3.5 sm:px-5 sm:py-4 lg:w-[28rem]">
        <div className="min-w-0 pr-4">
          <dt className="text-[13.5px] font-medium text-ink-muted">Aplicado</dt>
          <dd className="mt-0.5 truncate text-[19px] leading-7 font-semibold tracking-tight text-ink sm:text-[22px] sm:leading-8">{maskedMoney(shown.cost, hidden)}</dd>
        </div>
        <div className="min-w-0 border-l border-line pl-4 sm:pl-5">
          <dt className="text-[13.5px] font-medium text-ink-muted">
            {/* One line on a phone too, so the two values sit side by side. */}
            <span className="sm:hidden" aria-hidden="true">
              Proventos em 12m
            </span>
            <span className="max-sm:sr-only">Proventos em 12 meses</span>
          </dt>
          {dividends > 0 ? (
            <dd className="mt-0.5 truncate text-[19px] leading-7 font-semibold tracking-tight text-ink sm:text-[22px] sm:leading-8">{maskedMoney(shown.dividends, hidden)}</dd>
          ) : (
            <dd className="mt-1 text-[15px] leading-6 text-ink-subtle sm:mt-1.5">Nenhum registrado</dd>
          )}
        </div>
      </dl>
    </section>
  );
}
