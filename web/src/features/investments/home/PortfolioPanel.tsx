import { useState } from "react";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { formatPercent } from "@/lib/format";
import { cx } from "@/lib/cx";
import type { Holding } from "@/server/api/investments";
import type { HistoryRange } from "@/server/api/market-types";
import type { AssetClass } from "@/domain/investments";
import { CLASS_INFO } from "../classes";
import { MOTION_MS, useEntrance } from "../motion";
import { classShares } from "../portfolio-view";
import { ShareDonut, type ShareItem } from "../ShareDonut";
import { maskedMoney } from "../text";
import { EvolutionView } from "./EvolutionPanel";
import { useEvolution } from "./evolution";
import { panelClasses } from "./panel";

type View = "categories" | "evolution";

const pct = (share: number) => formatPercent(Math.round(share * 1000) / 1000);

/** One panel, two readings of the portfolio: how it is split now, or how it got here. */
export function PortfolioPanel({ holdings, total, hidden, className }: { holdings: Holding[]; total: number; hidden: boolean; className?: string }) {
  const [view, setView] = useState<View>("categories");
  const [range, setRange] = useState<HistoryRange>("6m");
  // The history is asked for only when it is shown.
  const evolution = useEvolution(view === "evolution" ? range : null);
  return (
    <section aria-label="Sua carteira" className={cx(panelClasses, "flex min-h-0 flex-col gap-5 p-5 sm:p-6", className)}>
      <SegmentedControl
        label="O que ver da carteira"
        value={view}
        onChange={setView}
        className="self-start max-sm:flex max-sm:w-full max-sm:*:flex-1"
        options={[
          { value: "categories", label: "Categorias" },
          { value: "evolution", label: "Evolução" },
        ]}
      />
      {view === "categories" ? <Categories items={classShares(holdings)} total={total} hidden={hidden} /> : <EvolutionView range={range} onRange={setRange} evolution={evolution} hidden={hidden} />}
    </section>
  );
}

/**
 * The ring with the group in focus in its middle, and a line per group. Laid out by the panel's own width, never clipped:
 * chips under the ring when narrow, the list beside it from @md, with the values from @xl.
 */
function Categories({ items, total, hidden }: { items: ShareItem[]; total: number; hidden: boolean }) {
  const [active, setActive] = useState<string | null>(null);
  const sweep = useEntrance(MOTION_MS, 120);
  const shown = items.find((i) => i.key === active) ?? items[0];
  return (
    <div className="@container flex min-h-0 flex-1 flex-col">
      <div className="flex flex-1 flex-col items-center justify-center gap-6 @md:flex-row @md:gap-7 @xl:gap-10">
        <ShareDonut
          items={items}
          noun={["categoria", "categorias"]}
          total={total}
          hidden={hidden}
          active={active}
          onActive={setActive}
          sweep={sweep}
          className="max-sm:max-w-[200px] shrink-0 @md:w-40 @xl:w-60 @xl:max-w-60"
          center={
            shown ? (
              <>
                <span className="max-w-[8.5rem] truncate text-[13px] leading-5 text-ink-muted">{shown.label}</span>
                <span className="text-[28px] leading-9 font-semibold tracking-tight text-ink @xl:text-[30px]">{pct(shown.share)}</span>
                <span className="text-[12.5px] leading-5 text-ink-muted">{maskedMoney(shown.value_cents, hidden)}</span>
              </>
            ) : null
          }
        />
        <ul aria-label="Categorias da carteira" className="flex w-full flex-wrap justify-center gap-2 @md:w-auto @md:min-w-0 @md:flex-1 @md:flex-col @md:items-stretch @md:gap-0.5 @xl:max-w-sm">
          {items.map((item) => (
            <li key={item.key}>
              <button
                type="button"
                aria-pressed={active === item.key}
                aria-label={`${item.label}: ${pct(item.share)}${hidden ? "" : `, ${maskedMoney(item.value_cents, false)}`}`}
                onClick={() => setActive((current) => (current === item.key ? null : item.key))}
                onPointerEnter={(event) => event.pointerType === "mouse" && setActive(item.key)}
                onPointerLeave={(event) => event.pointerType === "mouse" && setActive(null)}
                className={cx(
                  "num inline-flex h-9 w-full items-center gap-2.5 rounded-full px-3.5 text-[14px] @md:h-10 @md:text-[14.5px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus @md:rounded-xl",
                  active === item.key ? "bg-surface-muted" : "bg-surface-muted @md:bg-transparent @md:hover:bg-surface-muted",
                )}
              >
                <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ background: `#${item.color}` }} />
                {/* The short name: the full one is in the middle of the ring and in the button's label. */}
                <span className="min-w-0 truncate text-ink">{shortName(item)}</span>
                <span className="ml-auto shrink-0 pl-4 font-semibold text-ink">{pct(item.share)}</span>
                <span className="hidden shrink-0 pl-3 text-right text-[13.5px] whitespace-nowrap text-ink-muted @xl:inline @xl:min-w-[6.5rem]">{maskedMoney(item.value_cents, hidden)}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

const shortName = (item: ShareItem) => (item.key in CLASS_INFO ? CLASS_INFO[item.key as AssetClass].short : item.label);
