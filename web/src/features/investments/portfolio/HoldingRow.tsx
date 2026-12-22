import { ArrowDownLeftIcon, ArrowUpRightIcon, ChevronRightIcon } from "@/components/icons";
import { isQuoted } from "@/domain/investments";
import { cx } from "@/lib/cx";
import type { Holding } from "@/server/api/investments";
import { AssetMark } from "../AssetMark";
import { useInvestmentsArea } from "../InvestmentsShell";
import { resultChip } from "../PositionResult";
import { changeText, changeTone, formatPrice, maskedMoney, maskedSigned, quantityText, resultShare, valueNote, yieldText } from "../text";

/** One investment: what it is, what went in, what it is worth and how much it gained, in R$ and %. The whole row opens the details. */
export function HoldingRow({ holding: h, hidden, onOpen }: { holding: Holding; hidden: boolean; onOpen: () => void }) {
  const { today } = useInvestmentsArea();
  const quoted = isQuoted(h.class);
  const title = quoted ? (h.symbol ?? h.name) : h.name;
  const detail = quoted ? quantityText(h.class, h.quantity, h.symbol) : h.terms ? yieldText(h.terms) : "Valor que você informa";
  const note = h.closed ? null : valueNote(h, today);
  const result = h.closed ? h.realized_cents + h.dividends_cents : h.result_cents;
  const share = h.closed ? null : resultShare(h.result_cents, h.cost_cents);
  const Arrow = result < 0 ? ArrowDownLeftIcon : ArrowUpRightIcon;
  const prices = quoted && !h.closed && h.average_price !== null && h.price !== null;

  return (
    <li>
      <button type="button" onClick={onOpen} className="group -mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-xl px-2 py-3 text-left transition-colors hover:bg-surface-muted focus-visible:-outline-offset-2">
        <AssetMark assetClass={h.class} symbol={h.symbol} name={h.name} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] leading-6 font-semibold text-ink">{title}</span>
          <span className="num block truncate text-[13.5px] leading-5 text-ink-muted">
            {h.closed ? "Encerrado" : detail}
            {quoted && !h.closed && h.name !== h.symbol ? <span className="max-sm:hidden"> · {h.name}</span> : null}
          </span>
          {note ? <span className="block truncate text-[13px] leading-5 text-ink-subtle">{note}</span> : null}
        </span>

        {/* What went in, and the price paid against today's. */}
        {h.closed ? null : (
          <span className="num hidden w-44 shrink-0 text-right md:block">
            <span className="block text-[12.5px] leading-5 text-ink-subtle">Investido</span>
            <span className="block text-[14px] leading-5 font-medium whitespace-nowrap text-ink-muted">{maskedMoney(h.cost_cents, hidden)}</span>
            {prices ? (
              <span className="block truncate text-[12.5px] leading-5 text-ink-subtle">
                {formatPrice(h.average_price!)} → {formatPrice(h.price!)}
              </span>
            ) : null}
          </span>
        )}

        <span className="num flex shrink-0 flex-col items-end">
          <span className="text-[12.5px] leading-5 text-ink-subtle max-sm:hidden">{h.closed ? "Resultado final" : "Valor atual"}</span>
          <span className="text-[15.5px] leading-6 font-semibold whitespace-nowrap text-ink">{h.closed ? maskedSigned(result, hidden) : maskedMoney(h.value_cents, hidden)}</span>
          {h.closed ? null : (
            <span className="mt-0.5 flex items-center gap-1.5 whitespace-nowrap">
              <span className="sr-only">Valorização: </span>
              {!hidden ? <span className={cx("text-[13px] font-medium max-sm:hidden", changeTone(result))}>{maskedSigned(result, hidden)}</span> : null}
              <span className={cx("inline-flex items-center gap-0.5 rounded-full px-2 py-px text-[13px] leading-5 font-semibold", resultChip(share ?? result))}>
                {result !== 0 ? <Arrow aria-hidden="true" className="size-3.5" /> : null}
                {share !== null ? changeText(share) : maskedSigned(result, hidden)}
              </span>
            </span>
          )}
        </span>
        <ChevronRightIcon aria-hidden="true" className="size-5 shrink-0 text-ink-subtle transition-transform group-hover:translate-x-0.5 max-lg:hidden" />
      </button>
    </li>
  );
}
