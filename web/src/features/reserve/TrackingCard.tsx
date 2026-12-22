import { useState } from "react";
import { YelActor, type YelScene } from "@/components/brand/YelActor";
import { Block } from "@/components/common/Card";
import { Button } from "@/components/ui/Button";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { addMonths, MONTH_SHORT, monthLabel, monthOf, parseYm, type IsoDate, type YearMonth } from "@/domain/dates";
import { annualYield, forecastReserve, projectReserve, type Forecast } from "@/domain/reserve";
import { niceTicks } from "@/features/reports/chartMath";
import { ChartTip, Gridlines, scaleOf, ValueAxis } from "@/features/reports/chartParts";
import { useChartCursor } from "@/features/reports/useChartCursor";
import { cx } from "@/lib/cx";
import { plural } from "@/lib/format";
import type { Reserve, ReserveMonth } from "@/server/api/reserve";
import { shortMoney } from "./status";

type Props = {
  reserve: Reserve;
  /** Last 12 months, oldest first; the last one is the current month. */
  history: ReserveMonth[];
  today: IsoDate;
  onPlan: () => void;
};

type View = "past" | "future";
export type Bar = { month: YearMonth; /** Under the bar. */ tick: string; saved: number; earned: number; /** The current month among the past ones. */ strong?: boolean };

const MAX_BARS = 12;
const GROWTH_MONTHS = 3;

const MARKS = { saved: "size-2.5 shrink-0 rounded-[3px] bg-accent", earned: "size-2.5 shrink-0 rounded-[3px] bg-support" };

/** How the reserve grew and how it will grow with the plan, as bars, until it is complete. */
export function TrackingCard({ reserve, history, today, onPlan }: Props) {
  const { plan, current_cents: current } = reserve;
  const past = pastBars(history);
  const forecast = forecastReserve(plan, current, today);
  // One lonely bar says little: with a plan, the future is the better start.
  const [view, setView] = useState<View>(past.length < 2 && forecast?.months ? "future" : "past");
  const [yields, setYields] = useState(true);

  const annual = annualYield(plan);
  const canYield = Boolean(forecast?.months && forecast.yield_cents > 0);
  const withYield = canYield && yields;
  const ahead = view === "future";
  const bars = !ahead ? past : forecast?.months ? futureBars(current, forecast, withYield ? annual : 0, today) : [];

  return (
    <Block title="Acompanhamento" className="flex flex-col">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5">
        <SegmentedControl
          label="Período"
          size="sm"
          value={view}
          onChange={setView}
          options={[
            { value: "past", label: "Até aqui" },
            { value: "future", label: "Daqui pra frente" },
          ]}
        />
        {ahead && canYield ? (
          <SegmentedControl
            label="Rendimento na projeção"
            size="sm"
            value={yields ? "with" : "without"}
            onChange={(value) => setYields(value === "with")}
            options={[
              { value: "with", label: "Com rendimento" },
              { value: "without", label: "Sem rendimento" },
            ]}
          />
        ) : null}
      </div>

      {bars.length ? (
        <>
          <p className="num mt-4 text-[15px] leading-6 font-medium text-ink">{ahead ? futureText(withYield ? forecast!.yield_cents : 0) : pastText(history, current)}</p>
          {withYield && ahead ? (
            <ul className="mt-2 flex gap-4 text-[13.5px] text-ink-muted">
              <li className="flex items-center gap-2">
                <span aria-hidden="true" className={MARKS.saved} />
                Guardado
              </li>
              <li className="flex items-center gap-2">
                <span aria-hidden="true" className={MARKS.earned} />
                Rendimento
              </li>
            </ul>
          ) : null}
          {/* A new view is a new chart: it grows again and drops the highlighted bar. */}
          <BarChart key={`${view}-${withYield}`} bars={bars} ahead={ahead} />
        </>
      ) : !ahead ? (
        <Message scene="box" text="Guarde o primeiro valor e veja sua reserva crescer aqui." />
      ) : (
        <Message scene="explain" text={forecast ? "Experimente outro valor por mês para ver sua reserva crescer." : "Diga quanto quer guardar por mês e veja sua reserva crescer."} action={forecast ? "Ajustar meu plano" : "Fazer meu plano"} onAction={onPlan} />
      )}
    </Block>
  );
}

export function Message({ scene, text, action, onAction }: { scene: YelScene; text: string; action?: string; onAction?: () => void }) {
  return (
    <div className="flex min-h-[240px] flex-1 flex-col items-center justify-center py-4 text-center">
      <YelActor scene={scene} size={96} />
      <p className="mt-4 max-w-xs text-[15px] leading-relaxed text-ink">{text}</p>
      {action ? (
        <Button variant="soft" className="mt-4" onClick={onAction}>
          {action}
        </Button>
      ) : null}
    </div>
  );
}

export function BarChart({ bars, ahead, name = "Guardado" }: { bars: Bar[]; ahead: boolean; /** What a bar with one part is. */ name?: string }) {
  const count = bars.length;
  const { active, cursorProps } = useChartCursor(count);
  const ticks = niceTicks(0, Math.max(...bars.map((b) => b.saved + b.earned)), 3);
  const at = scaleOf(ticks);
  const picked = active === null ? null : bars[active];
  // The past is read from the current month back, the future from today on.
  const order = (i: number) => (ahead ? i : count - 1 - i);
  const every = ahead ? (count > 6 ? 2 : 1) : 1;
  const everyOnPhones = ahead ? (count > 8 ? 3 : count > 4 ? 2 : 1) : count > 6 ? 2 : 1;

  return (
    <div className="mt-5 grid min-h-[220px] flex-1 grid-cols-[auto_minmax(0,1fr)] grid-rows-[minmax(0,1fr)_auto] gap-x-3">
      <ValueAxis ticks={ticks} at={at} />
      <div {...cursorProps} aria-label={`${ahead ? `Projeção: ${name.toLowerCase()}` : "Reserva no fim de cada mês"}. Use as setas para ver cada barra.`} className="relative touch-pan-y rounded-lg outline-offset-4">
        <Gridlines ticks={ticks} at={at} />
        {bars.map((bar, i) => (
          <div key={bar.month} aria-hidden="true" className={cx("absolute inset-y-0 rounded-lg", i === active && "bg-ink/5")} style={{ left: `${(i / count) * 100}%`, width: `${100 / count}%` }}>
            <Column bar={bar} share={100 - at(bar.saved + bar.earned)} soft={!ahead && !bar.strong} delay={i * 20} />
          </div>
        ))}
        <div role="status" className="pointer-events-none">
          {picked && active !== null ? (
            <ChartTip
              title={monthLabel(picked.month)}
              items={
                picked.earned > 0
                  ? [
                      { name: "Guardado", cents: picked.saved, mark: MARKS.saved },
                      { name: "Rendimento", cents: picked.earned, mark: MARKS.earned },
                    ]
                  : []
              }
              total={{ name: picked.earned > 0 ? "Total" : name, cents: picked.saved + picked.earned }}
              center={((active + 0.5) / count) * 100}
              half={50 / count}
            />
          ) : null}
        </div>
      </div>
      <div aria-hidden="true" className="num col-start-2 mt-2.5 flex text-[13px] leading-[17px] text-ink-subtle">
        {bars.map((bar, i) => (
          <span key={bar.month} className={cx("flex min-w-0 flex-1 justify-center", i === active && "font-semibold text-ink", order(i) % every !== 0 && "sm:invisible", order(i) % everyOnPhones !== 0 && "max-sm:invisible")}>
            <span className="-mx-6 whitespace-nowrap">{bar.tick}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

/** One bar, or two parts with a gap between them. It grows from the base when it appears. */
function Column({ bar, share, soft, delay }: { bar: Bar; share: number; soft: boolean; delay: number }) {
  if (share <= 0) return null;
  return (
    <div
      className="absolute inset-x-0 bottom-0 mx-auto flex min-h-[3px] w-[64%] max-w-9 origin-bottom flex-col gap-0.5 overflow-hidden rounded-t-[5px] transition-[scale] duration-300 ease-out motion-reduce:transition-none starting:scale-y-0"
      style={{ height: `${share}%`, transitionDelay: `${delay}ms` }}
    >
      {bar.earned > 0 ? <span className="min-h-0.5 bg-support" style={{ flex: `${bar.earned} 1 0` }} /> : null}
      {bar.saved > 0 ? <span className={soft ? "bg-accent/40" : "bg-accent"} style={{ flex: `${bar.saved} 1 0` }} /> : null}
    </div>
  );
}

/** From the first month with money on. */
export function pastBars(history: ReserveMonth[]): Bar[] {
  const first = history.findIndex((h) => h.balance_cents > 0);
  if (first < 0) return [];
  return history.slice(first).map(({ month, balance_cents }, i, all) => ({ month, tick: MONTH_SHORT[parseYm(month).month - 1], saved: Math.max(0, balance_cents), earned: 0, strong: i === all.length - 1 }));
}

/** Evenly spaced months from today until the reserve is complete. */
function futureBars(current: number, forecast: Forecast, annual: number, today: IsoDate): Bar[] {
  // With no yield the same deposits take longer.
  const months = (annual > 0 ? forecast.months : (forecast.months_without_yield ?? forecast.months)) ?? 0;
  const balances = projectReserve(current, forecast.monthly_cents, annual, months);
  const count = Math.min(MAX_BARS, months + 1);
  return Array.from({ length: count }, (_, i) => {
    const n = Math.round((i * months) / (count - 1));
    const saved = current + forecast.monthly_cents * n;
    return { month: addMonths(monthOf(today), n), tick: n ? plural(n, "mês", "meses") : "Hoje", saved, earned: Math.max(0, balances[n] - saved) };
  });
}

export function pastText(history: ReserveMonth[], current: number) {
  const before = history.at(-1 - GROWTH_MONTHS);
  const growth = before ? history[history.length - 1].balance_cents - before.balance_cents : 0;
  return growth > 0 ? `Sua reserva cresceu ${shortMoney(growth)} nos últimos ${GROWTH_MONTHS} meses.` : `Você tem ${shortMoney(current)} guardados.`;
}

const futureText = (earned: number) => (earned > 0 ? `O rendimento soma cerca de ${shortMoney(Math.round(earned / 100) * 100)} no caminho.` : "Guardando um pouco por mês, sua reserva cresce assim.");
