import { useState } from "react";
import { ChartLineIcon } from "@/components/icons";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { Switch } from "@/components/ui/Switch";
import { formatBRL } from "@/domain/money";
import { axisMoney } from "@/features/reports/chartMath";
import { cx } from "@/lib/cx";
import type { HistoryRange } from "@/server/api/market-types";
import { pointLabel } from "../chart";
import { useInvestmentsArea } from "../InvestmentsShell";
import { changeText, changeTone, maskedSigned } from "../text";
import { TimeChart } from "../TimeChart";
import { CompareChart, type CompareSeries } from "./CompareChart";
import { COMPARE_MIN_DAYS, EVOLUTION_RANGES, FEW_POINTS, lastOf, periodDays, periodWords, type EvolutionData } from "./evolution";

type Props = {
  range: HistoryRange;
  onRange: (range: HistoryRange) => void;
  evolution: { data: EvolutionData | null; error: string | null; loading: boolean; retry: () => void };
  hidden: boolean;
};

/** How the portfolio got here: a crisp line over the range, and on request its return next to the CDI and the Ibovespa. */
export function EvolutionView({ range, onRange, evolution: { data, error, loading, retry }, hidden }: Props) {
  const { today } = useInvestmentsArea();
  const [compare, setCompare] = useState(false);
  const points = data?.points ?? [];
  const words = periodWords(range, data?.since ?? null, today);
  const days = data ? periodDays(data) : 0;
  const drawn = points.length >= FEW_POINTS;
  // The same real period for the three: the line's own first and last points.
  const comparable = drawn && days >= COMPARE_MIN_DAYS;
  const series: CompareSeries[] = data
    ? [
        // The person's line in the brand orange; the CDI a quiet gray; the Ibovespa the calm indigo of the palette (lighter on dark).
        { key: "portfolio", label: "Sua carteira", short: "Carteira", values: data.returns, tone: "text-accent", main: true },
        { key: "cdi", label: "CDI", short: "CDI", values: data.benchmarks.cdi, tone: "text-ink-subtle" },
        { key: "ibovespa", label: "Ibovespa", short: "Ibovespa", values: data.benchmarks.ibovespa, tone: "text-[#5468dc] dark:text-support" },
      ]
    : [];
  const ends = series.map((s) => ({ ...s, end: lastOf(s.values) }));
  const first = points[0];
  const last = points.at(-1);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
        <p className="num min-h-6 text-[15px] leading-6 text-ink-muted">
          {data && !loading ? (
            <>
              <span className={cx("font-semibold", changeTone(data.change_cents))}>
                {data.change_ratio !== null ? changeText(data.change_ratio) : maskedSigned(data.change_cents, hidden)}
              </span>
              {data.change_ratio !== null && !hidden ? <span className={cx("font-medium", changeTone(data.change_cents))}> ({maskedSigned(data.change_cents, hidden)})</span> : null} {words}
              <span className="block text-[13px] leading-5 text-ink-subtle">Sem contar o que você aplicou ou retirou.</span>
            </>
          ) : null}
        </p>
        <SegmentedControl label="Período" size="sm" value={range} onChange={onRange} options={EVOLUTION_RANGES.map(({ value, label }) => ({ value, label }))} />
      </div>

      {loading ? (
        <div role="status" aria-label="Carregando a evolução" className="h-64 animate-pulse rounded-2xl bg-surface-muted sm:h-72" />
      ) : error ? (
        <div className="grid h-48 place-items-center rounded-2xl bg-surface-muted px-4 text-center text-[14px] text-ink-muted">
          <p>
            Não foi possível carregar a evolução agora.{" "}
            <button type="button" onClick={retry} className="font-semibold text-accent-text underline underline-offset-4">
              Tentar de novo
            </button>
          </p>
        </div>
      ) : !data || !first || !last ? null : !drawn ? (
        // Two or three points draw a ramp that says nothing: the numbers so far, and when the line comes.
        <div className="flex flex-1 flex-col items-center justify-center px-2 py-8 text-center">
          <span aria-hidden="true" className="grid size-12 place-items-center rounded-2xl bg-accent-soft text-accent-text">
            <ChartLineIcon className="size-6" />
          </span>
          <p className="mt-4 text-[15.5px] font-semibold text-ink">O gráfico ganha forma com o passar dos dias</p>
          <p className="mt-1 max-w-sm text-[14px] leading-relaxed text-balance text-ink-muted">
            {data.since ? `Sua carteira tem história desde ${data.since.slice(8, 10)}/${data.since.slice(5, 7)}.` : "Sua carteira ainda é nova."} A linha aparece com mais alguns dias de preços.
          </p>
        </div>
      ) : (
        <>
          {compare && comparable ? (
            <CompareChart
              moments={points.map((p) => p.at)}
              series={series}
              formatAt={(at) => pointLabel(at, range)}
              label={`Rendimento da carteira, do CDI e do Ibovespa ${words}`}
              summary={`${words[0].toUpperCase()}${words.slice(1)}: ${ends.map((s) => `${s.label} ${s.end === null ? "sem dado" : changeText(s.end)}`).join(", ")}. Só para comparar, não é recomendação.`}
              fill
              drawKey={`compare-${range}-${points.length}`}
            />
          ) : (
            <TimeChart
              points={points.map((p) => ({ at: p.at, value: p.value_cents }))}
              formatValue={formatBRL}
              formatAxis={axisMoney}
              formatAt={(at) => pointLabel(at, range)}
              hidden={hidden}
              plotClassName="h-56 sm:h-64 lg:h-full lg:min-h-40"
              fill
              drawKey={`value-${range}-${points.length}-${last.value_cents}`}
              label={`Valor da carteira ${words}`}
              summary={
                hidden
                  ? `Gráfico do valor da carteira ${words}, com os valores escondidos.`
                  : `A carteira foi de ${formatBRL(first.value_cents)}, em ${pointLabel(first.at, range)}, para ${formatBRL(last.value_cents)}, em ${pointLabel(last.at, range)}.`
              }
            />
          )}
          {comparable ? (
            <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-t border-line pt-4">
              {/* The same period for the three, in plain words; the lines only on request. */}
              <ul aria-label={`Rendimento ${words}`} className="num flex flex-wrap gap-x-5 gap-y-1.5 text-[14px]">
                {ends.map((s) => (
                  <li key={s.key} className="flex items-center gap-2">
                    {compare ? (
                      <span aria-hidden="true" className={cx("w-4 rounded-full bg-current", s.main ? "h-[3px]" : "h-0.5", s.tone)} />
                    ) : null}
                    <span className="text-ink-muted">{s.label}</span>
                    <span className="font-semibold text-ink">{s.end === null ? "—" : changeText(s.end)}</span>
                  </li>
                ))}
              </ul>
              <Switch size="sm" labelSide="end" checked={compare} onChange={setCompare} label="Comparar no gráfico" />
            </div>
          ) : null}
        </>
      )}
      {data?.partial && !loading ? <p className="text-[13px] text-ink-muted">Alguns investimentos ainda não têm histórico de preço e entram pelo valor aplicado.</p> : null}
    </div>
  );
}
