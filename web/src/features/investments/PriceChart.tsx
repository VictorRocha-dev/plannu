import { useState } from "react";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { brDate } from "@/domain/dates";
import { cx } from "@/lib/cx";
import type { History, HistoryRange, QuotedClass } from "@/server/api/market-types";
import { axisPrice, pointLabel, RANGE_OPTIONS, rangeWords } from "./chart";
import { pointIndexOf } from "./portfolio-view";
import { changeText, changeTone, formatPrice, formatQuantity } from "./text";
import { TimeChart, type ChartMarker } from "./TimeChart";
import { useMarket } from "./useMarket";

type Props = {
  assetClass: QuotedClass;
  symbol: string;
  initialRange?: HistoryRange;
  /** The ranges offered; all of them by default. */
  ranges?: HistoryRange[];
  /** Shows the last amounts it paid. */
  dividends?: boolean;
  /** The person's average price, drawn as a dashed line. */
  average?: number | null;
  /** The person's buys, marked on the line. */
  buys?: { date: string; quantity: number | null }[];
  className?: string;
};

/** Price of a paper or coin over time, and the last amounts it paid. Information only. */
export function PriceChart({ assetClass, symbol, initialRange = "1m", ranges, dividends = true, average = null, buys = [], className }: Props) {
  const [range, setRange] = useState<HistoryRange>(initialRange);
  const { data, error, loading, retry } = useMarket<History>(`/api/market/history?class=${assetClass}&symbol=${encodeURIComponent(symbol)}&range=${range}`);
  const points = (data?.points ?? []).map((p) => ({ at: p.date, value: p.price }));
  const words = rangeWords(range);
  const options = RANGE_OPTIONS.filter((r) => !ranges || ranges.includes(r.value));
  const first = points[0];
  const last = points.at(-1);
  const change = first && last && first.value ? last.value / first.value - 1 : null;
  const moments = points.map((p) => p.at);
  const markers: ChartMarker[] = buys.flatMap((b) => {
    const index = pointIndexOf(moments, b.date);
    return index === null ? [] : [{ index, label: `Sua compra${b.quantity ? ` de ${formatQuantity(b.quantity)}` : ""} em ${brDate(b.date)}` }];
  });

  return (
    <section aria-label="Preço ao longo do tempo" className={cx("flex flex-col gap-3", className)}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className="num min-h-6 text-[14px] text-ink-muted">
          {change !== null && points.length > 1 ? (
            <>
              <span className={cx("font-semibold", changeTone(change))}>{changeText(change)}</span> {words}
            </>
          ) : null}
        </p>
        <SegmentedControl label="Período do gráfico" size="sm" value={range} onChange={setRange} options={options.map(({ value, label }) => ({ value, label }))} />
      </div>
      {loading ? (
        <div role="status" aria-label="Carregando o gráfico" className="h-[15.5rem] animate-pulse rounded-2xl bg-surface-muted sm:h-[17.5rem]" />
      ) : error || points.length < 2 ? (
        <div className="grid h-40 place-items-center rounded-2xl bg-surface-muted px-4 text-center text-[14px] text-ink-muted">
          <p>
            {error ? "Não foi possível carregar o gráfico agora." : `Ainda não temos preços ${words}.`}{" "}
            {error ? (
              <button type="button" onClick={retry} className="font-semibold text-accent-text underline underline-offset-4">
                Tentar de novo
              </button>
            ) : null}
          </p>
        </div>
      ) : (
        <TimeChart
          points={points}
          formatValue={formatPrice}
          formatAxis={axisPrice}
          formatAt={(at) => pointLabel(at, range)}
          label={`Preço de ${symbol} ${words}`}
          reference={average ? { value: average, label: `Seu preço médio ${formatPrice(average)}` } : null}
          markers={markers}
          summary={`${words[0].toUpperCase()}${words.slice(1)}, o preço de ${symbol} foi de ${formatPrice(first!.value)}, em ${pointLabel(first!.at, range)}, para ${formatPrice(last!.value)}, em ${pointLabel(last!.at, range)}. O menor foi ${formatPrice(Math.min(...points.map((p) => p.value)))} e o maior, ${formatPrice(Math.max(...points.map((p) => p.value)))}.`}
        />
      )}
      {!loading && points.length > 1 && (average || markers.length) ? (
        <ul className="flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-ink-muted">
          {average ? (
            <li className="flex items-center gap-2">
              <span aria-hidden="true" className="w-5 border-t-[1.5px] border-dashed border-ink/60" />
              Seu preço médio
            </li>
          ) : null}
          {markers.length ? (
            <li className="flex items-center gap-2">
              <span aria-hidden="true" className="size-2 rotate-45 rounded-[2px] ring-2 ring-ink" />
              {markers.length === 1 ? "Sua compra" : "Suas compras"}
            </li>
          ) : null}
        </ul>
      ) : null}
      {dividends && data?.dividends.length ? <Dividends items={data.dividends.slice(0, 4)} /> : null}
    </section>
  );
}

function Dividends({ items }: { items: History["dividends"] }) {
  return (
    <div className="mt-2">
      <h3 className="text-[15px] font-semibold text-ink">Últimos proventos pagos</h3>
      <p className="text-[13px] text-ink-muted">Por cota ou ação, só como informação.</p>
      <ul className="num mt-2 divide-y divide-line rounded-2xl bg-surface-muted px-4">
        {items.map((d, i) => (
          <li key={`${d.date}-${i}`} className="flex justify-between gap-3 py-2.5 text-[14px]">
            <span className="text-ink-muted">{brDate(d.date)}</span>
            <span className="font-medium text-ink">{formatPrice(d.amount)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
