import { isQuoted } from "@/domain/investments";
import { formatPercent } from "@/lib/format";
import { cx } from "@/lib/cx";
import type { Holding } from "@/server/api/investments";
import { CLASS_INFO } from "../classes";
import { concentration } from "../portfolio-view";
import { panelClasses } from "./panel";

/** One color per place, from the class palette, never green; the rest in gray. */
const COLORS = [CLASS_INFO.crypto.color, CLASS_INFO.fixed.color, CLASS_INFO.stock.color, CLASS_INFO.bdr.color, CLASS_INFO.etf.color];
const pct = (share: number) => formatPercent(Math.round(share * 1000) / 1000);

/** How much the biggest investments hold, in one plain sentence and one bar. Information, not advice. */
export function Concentration({ holdings, className }: { holdings: Holding[]; className?: string }) {
  const found = concentration(holdings);
  if (!found || found.count < 2) return null;
  const { top, share, count } = found;
  const total = holdings.reduce((sum, h) => sum + Math.max(0, h.value_cents), 0);
  const all = count <= top.length;
  const shareOf = (h: Holding) => Math.max(0, h.value_cents) / total;
  return (
    <section aria-labelledby="concentration-title" className={cx(panelClasses, "@container flex flex-col p-5 sm:p-6", className)}>
      {/* Side by side only when the panel itself is wide, whatever the screen. */}
      <div className="flex flex-1 flex-col justify-between gap-4 @3xl:flex-row @3xl:items-center @3xl:gap-10">
        <div className="@3xl:w-[42%] @3xl:shrink-0">
          <h2 id="concentration-title" className="text-[15.5px] font-semibold tracking-tight text-ink">
            Concentração
          </h2>
          <p className="mt-0.5 max-w-prose text-[14px] leading-relaxed text-ink-muted">
            {all ? (
              <>
                O maior dos seus {count} investimentos, <strong className="font-semibold text-ink">{nameOf(top[0])}</strong>, é <strong className="font-semibold text-ink">{pct(shareOf(top[0]))}</strong> da carteira.
              </>
            ) : (
              <>
                Seus 5 maiores investimentos somam <strong className="font-semibold text-ink">{pct(share)}</strong> da carteira.
              </>
            )}{" "}
            Quanto maior essa parte, mais o resultado depende de poucos nomes.
          </p>
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          {/* The whole portfolio as one bar: each of the biggest in its color, the rest in gray. */}
          <div aria-hidden="true" className="flex h-2.5 overflow-hidden rounded-full bg-ink/8">
            {top.map((h, i) => (
              <span key={h.id} className="h-full border-r-2 border-surface last:border-r-0" style={{ width: `${shareOf(h) * 100}%`, background: `#${COLORS[i]}` }} />
            ))}
          </div>
          {/* A ranked list when the panel is narrow, a single row of names when it is wide. */}
        <ul className="num flex flex-col gap-1.5 text-[13.5px] @3xl:flex-row @3xl:flex-wrap @3xl:gap-x-4 @3xl:gap-y-1">
            {top.map((h, i) => (
              <li key={h.id} className="flex items-center gap-1.5">
                <span aria-hidden="true" className="size-2 rounded-full" style={{ background: `#${COLORS[i]}` }} />
                <span className="text-ink-muted">{nameOf(h)}</span>
                <span className="ml-auto pl-3 font-semibold text-ink @3xl:ml-0 @3xl:pl-0">{pct(shareOf(h))}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

const nameOf = (h: Holding) => (isQuoted(h.class) ? (h.symbol ?? h.name) : h.name);
