import { ArrowDownLeftIcon, ArrowUpRightIcon } from "@/components/icons";
import { isQuoted } from "@/domain/investments";
import { cx } from "@/lib/cx";
import type { Holding } from "@/server/api/investments";
import { changeText, changeTone, formatPrice, maskedMoney, maskedSigned, resultShare } from "./text";

type Props = {
  holding: Pick<Holding, "class" | "cost_cents" | "value_cents" | "result_cents" | "average_price" | "price" | "dividends_cents">;
  hidden: boolean;
  className?: string;
};

/** The soft background of a result: navy for a gain (never green), red for a loss. */
export const resultChip = (value: number | null) => (value === null || value === 0 ? "bg-surface-muted text-ink-muted" : value > 0 ? "bg-gain-soft text-gain" : "bg-danger-soft text-danger");

/** How much an open investment gained or lost, said plainly: the money, the percent, what went in and what it is worth now. */
export function PositionResult({ holding: h, hidden, className }: Props) {
  const share = resultShare(h.result_cents, h.cost_cents);
  const Arrow = h.result_cents < 0 ? ArrowDownLeftIcon : ArrowUpRightIcon;
  const top = Math.max(h.cost_cents, h.value_cents, 1);
  const prices = isQuoted(h.class) && h.average_price !== null && h.price !== null;
  const priceChange = prices && h.average_price ? h.price! / h.average_price - 1 : null;
  const gained = h.result_cents > 0 ? "ganhou" : h.result_cents < 0 ? "perdeu" : null;

  return (
    <section aria-label="Valorização" className={cx("num rounded-2xl bg-surface-muted p-4 sm:p-5", className)}>
      <p className="text-[13.5px] text-ink-muted">Valorização desde a compra</p>
      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
        <p className={cx("flex items-center gap-1.5 text-[26px] leading-9 font-semibold tracking-tight sm:text-[30px]", changeTone(h.result_cents))}>
          {h.result_cents !== 0 ? <Arrow aria-hidden="true" className="size-6 shrink-0" /> : null}
          {maskedSigned(h.result_cents, hidden)}
        </p>
        {share !== null ? <span className={cx("rounded-full px-2.5 py-0.5 text-[15px] font-semibold", resultChip(share))}>{changeText(share)}</span> : null}
      </div>
      <p className="mt-1 text-[14.5px] leading-6 text-ink-muted">
        Você investiu <strong className="font-semibold text-ink">{maskedMoney(h.cost_cents, hidden)}</strong> e hoje tem <strong className="font-semibold text-ink">{maskedMoney(h.value_cents, hidden)}</strong>
        {gained && share !== null ? `: ${gained} ${changeText(Math.abs(share)).replace("+", "")} sobre o que aplicou.` : "."}
      </p>

      {/* The two amounts side by side: the gap between the bars is the result. */}
      <dl className="mt-4 flex flex-col gap-2.5">
        <Bar label="Valor investido" value={maskedMoney(h.cost_cents, hidden)} width={h.cost_cents / top} className="bg-ink/25" />
        <Bar label="Valor atual" value={maskedMoney(h.value_cents, hidden)} width={h.value_cents / top} className={h.result_cents < 0 ? "bg-danger" : "bg-accent"} />
      </dl>

      {prices ? (
        <div className="mt-4 grid grid-cols-2 items-center gap-2 border-t border-line pt-4 sm:grid-cols-[1fr_auto_1fr]">
          <div className="min-w-0">
            <p className="text-[13px] text-ink-muted">
              Preço médio <span className="max-sm:hidden">que você pagou</span>
            </p>
            <p className="truncate text-[16px] font-semibold text-ink">{formatPrice(h.average_price!)}</p>
          </div>
          <span aria-hidden="true" className={cx("rounded-full px-2 py-0.5 text-[13px] font-semibold max-sm:hidden", resultChip(priceChange))}>
            {priceChange !== null ? changeText(priceChange) : "→"}
          </span>
          <div className="min-w-0 text-right">
            <p className="text-[13px] text-ink-muted">Preço atual</p>
            <p className="truncate text-[16px] font-semibold text-ink">{formatPrice(h.price!)}</p>
          </div>
        </div>
      ) : null}
      <p className="mt-3 text-[12.5px] text-ink-subtle">
        Antes dos impostos.{h.dividends_cents > 0 ? ` Além disso, você recebeu ${maskedMoney(h.dividends_cents, hidden)} em proventos.` : ""}
      </p>
    </section>
  );
}

function Bar({ label, value, width, className }: { label: string; value: string; width: number; className: string }) {
  return (
    <div className="grid grid-cols-[7.5rem_minmax(0,1fr)] items-center gap-3 max-sm:grid-cols-[6.5rem_minmax(0,1fr)]">
      <dt className="text-[13.5px] text-ink-muted">{label}</dt>
      <dd className="flex min-w-0 items-center gap-2.5">
        <span className="h-2.5 min-w-0 flex-1 overflow-hidden rounded-full bg-surface">
          <span className={cx("block h-full rounded-full", className)} style={{ width: `${Math.max(2, Math.min(100, width * 100))}%` }} />
        </span>
        <span className="shrink-0 text-[14px] font-semibold text-ink">{value}</span>
      </dd>
    </div>
  );
}
