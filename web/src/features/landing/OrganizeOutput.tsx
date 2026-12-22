import { CheckIcon } from "@/components/icons";
import { Amount } from "@/components/finance/Amount";
import { CategoryMark } from "@/components/finance/CategoryMark";
import { formatBRL } from "@/domain/money";
import { cx } from "@/lib/cx";
import { CountUp } from "./CountUp";
import type { Beat } from "./organize-timeline";
import { ORGANIZE } from "./organize-content";
import { LINES, outcome, PART, type Line } from "./statement";

const SKELETON = "rounded-full bg-surface-muted";
const fade = (on: boolean, later = false) => cx("transition-opacity", on ? "opacity-100 duration-500" : "opacity-0 duration-300", on && later && "delay-300");
const outcomeNow = outcome();

function Entry({ line, shown }: { line: Line; shown: boolean }) {
  const extra = line.installment ? `Parcela ${line.installment.number}/${line.installment.total}` : line.duplicate ? ORGANIZE.already : null;
  return (
    <li className="relative h-[54px]">
      <span aria-hidden="true" className={cx("absolute inset-0 flex items-center gap-3 transition-opacity duration-300", shown ? "opacity-0" : "opacity-100")}>
        <span className={cx(SKELETON, "size-10 shrink-0")} />
        <span className="grid flex-1 gap-2">
          <span className={cx(SKELETON, "h-2.5 w-[70%]")} />
          <span className={cx(SKELETON, "h-2 w-[38%]")} />
        </span>
        <span className={cx(SKELETON, "h-2.5 w-14")} />
      </span>
      <span className={cx("absolute inset-0 flex items-center gap-3 transition-[opacity,transform] duration-500", shown ? (line.duplicate ? "translate-y-0 opacity-60" : "translate-y-0 opacity-100") : "translate-y-2 opacity-0")}>
        <CategoryMark color={line.color} icon={line.icon} size={40} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] leading-tight font-medium text-ink">{line.name}</span>
          <span className="mt-1 flex items-center gap-2 text-[12.5px] leading-4 text-ink-muted">
            <span className="flex shrink-0 items-center gap-1.5 rounded-md px-1.5 py-0.5 font-medium text-ink" style={{ background: `color-mix(in srgb, #${line.color} 18%, transparent)` }}>
              <span className="size-1.5 rounded-full" style={{ background: `#${line.color}` }} />
              {line.category}
            </span>
            {extra ? <span className="truncate max-sm:hidden">{extra}</span> : null}
          </span>
        </span>
        <Amount cents={line.cents} className={cx("text-[15px] font-semibold", line.duplicate && "line-through")} />
      </span>
    </li>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "gain" | "danger" }) {
  return (
    <div className="rounded-2xl border border-line px-3.5 py-3">
      <p className="text-[13px] text-ink-muted">{label}</p>
      <p className={cx("num mt-0.5 text-[16px] leading-tight font-semibold", tone === "gain" ? "text-gain" : "text-danger")}>{value}</p>
    </div>
  );
}

/** The balance over the month as a soft line. Its end sits on the last number. */
function BalanceLine({ series, on }: { series: number[]; on: boolean }) {
  const low = Math.min(...series);
  const span = Math.max(...series) - low || 1;
  const points = series.map((value, i) => ({ x: (i / (series.length - 1)) * 300, y: 8 + (1 - (value - low) / span) * 56 }));
  const d = points.slice(1).reduce((path, p, i) => `${path} C${(points[i].x + p.x) / 2} ${points[i].y} ${(points[i].x + p.x) / 2} ${p.y} ${p.x} ${p.y}`, `M${points[0].x} ${points[0].y}`);
  const end = points[points.length - 1];
  return (
    <div className="relative mt-3 min-h-[56px] flex-1" role="img" aria-label={`${ORGANIZE.chart}: de ${formatBRL(series[0])} para ${formatBRL(series[series.length - 1])}`}>
      <svg viewBox="0 0 300 72" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible" aria-hidden="true">
        <defs>
          <linearGradient id="lp-flow-area" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="var(--yv-accent)" stopOpacity="0.22" />
            <stop offset="1" stopColor="var(--yv-accent)" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={`${d} L300 72 L0 72 Z`} fill="url(#lp-flow-area)" className={fade(on)} />
        <path d={d} pathLength={1} data-on={on} className="lp-draw" fill="none" stroke="var(--yv-accent)" strokeWidth="2.4" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      </svg>
      <span aria-hidden="true" className={cx("absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent ring-4 ring-surface transition-opacity delay-1000 duration-500", on ? "opacity-100" : "opacity-0")} style={{ left: `${(end.x / 300) * 100}%`, top: `${(end.y / 72) * 100}%` }} />
    </div>
  );
}

function Summary({ beat }: { beat: Beat }) {
  const o = outcomeNow;
  const on = beat.result;
  return (
    <div className="flex h-full flex-col gap-2.5">
      <h4 className="flex h-7 items-center justify-between text-[15px] font-semibold text-ink">
        <span>{beat.resolved ? ORGANIZE.resolved : "Atualizando os saldos"}</span>
        <span aria-hidden="true" className={cx("grid size-7 place-items-center rounded-full bg-accent text-on-accent transition-[opacity,transform] duration-500", beat.resolved ? "scale-100 opacity-100" : "scale-50 opacity-0")}>
          <CheckIcon size={16} />
        </span>
      </h4>
      <div className="grid min-h-0 flex-1 gap-2.5 xl:grid-cols-[1.25fr_1fr]">
        <div className="flex min-w-0 flex-col rounded-2xl border border-line px-4 py-3.5">
          <p className="flex items-center justify-between gap-2 text-[13px] text-ink-muted">
            {ORGANIZE.balance}
            <span className="num rounded-md whitespace-nowrap bg-gain-soft px-1.5 py-0.5 text-[12px] font-medium text-gain">+{formatBRL(o.balance - o.balanceBefore)}</span>
          </p>
          <CountUp from={o.balanceBefore} to={o.balance} on={on} className="num mt-1 block text-[24px] leading-tight font-semibold tracking-tight text-ink sm:text-[26px]" />
          <BalanceLine series={o.series} on={on} />
        </div>
        <ul className="grid content-center gap-2 rounded-2xl border border-line px-4 py-3 max-lg:gap-1.5 max-lg:py-2.5 lg:max-xl:hidden">
          {[
            { name: ORGANIZE.checking, value: o.checking, change: o.checkingChange },
            { name: ORGANIZE.savings, value: o.savings, change: 0 },
          ].map((account) => (
            <li key={account.name} className="flex items-center justify-between gap-3 first:border-b first:border-line first:pb-2">
              <span className="min-w-0">
                <span className="block truncate text-[14.5px] font-medium text-ink">{account.name}</span>
                <span className="num block text-[12.5px] text-ink-muted">{account.change ? `+${formatBRL(account.change)}` : "sem movimento"}</span>
              </span>
              <span className="num text-[15px] font-semibold whitespace-nowrap text-ink">{formatBRL(account.value)}</span>
            </li>
          ))}
        </ul>
      </div>
      <div className="grid gap-2.5">
        <div className="grid grid-cols-2 gap-2.5">
          <Stat label={ORGANIZE.income} value={`+${formatBRL(o.income)}`} tone="gain" />
          <Stat label={ORGANIZE.expenses} value={`-${formatBRL(o.expenses)}`} tone="danger" />
        </div>
        <div className="rounded-2xl border border-line px-3.5 py-3">
          <p className="num flex justify-between gap-2 text-[13px] text-ink-muted max-sm:flex-col max-sm:gap-0.5">
            <span className="truncate">{PART.name}</span>
            <span className="shrink-0">
              {formatBRL(o.partUsed)} de {formatBRL(PART.limit)}
            </span>
          </p>
          <span className="mt-2.5 block h-2 overflow-hidden rounded-full bg-surface-muted">
            <span className="lp-bar block h-full rounded-full bg-accent" style={{ transform: `scaleX(${on ? o.partUsed / PART.limit : 0})` }} />
          </span>
        </div>
      </div>
    </div>
  );
}

/** The card of the result: skeleton rows that become the new entries, then the summary of the month in their place. */
export function OrganizeOutput({ beat }: { beat: Beat }) {
  const listed = beat.phase === 3;
  return (
    <div className="grid h-full">
      <div className={cx("[grid-area:1/1]", fade(!beat.result), beat.result && "pointer-events-none")} aria-hidden={beat.result}>
        <h4 className="h-7 truncate text-[15px] font-semibold text-ink">{listed ? ORGANIZE.list : ORGANIZE.waiting}</h4>
        <ul className="mt-3 grid gap-1.5">
          {LINES.map((line, i) => (
            <Entry key={line.id} line={line} shown={i < beat.rows} />
          ))}
        </ul>
      </div>
      <div className={cx("[grid-area:1/1]", fade(beat.result, true), !beat.result && "pointer-events-none")} aria-hidden={!beat.result}>
        <Summary beat={beat} />
      </div>
    </div>
  );
}
