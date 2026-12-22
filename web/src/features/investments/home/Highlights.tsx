import Link from "next/link";
import { useState } from "react";
import { ArrowDownLeftIcon, ArrowRightIcon, ArrowUpRightIcon } from "@/components/icons";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { isQuoted } from "@/domain/investments";
import { cx } from "@/lib/cx";
import type { Holding } from "@/server/api/investments";
import type { QuotedClass } from "@/server/api/market-types";
import { AssetMark } from "../AssetMark";
import { assetPath, CLASS_INFO } from "../classes";
import { portfolioMovers, type MoverMode } from "../portfolio-view";
import { changeText, changeTone, holdingDetail, maskedMoney, maskedSigned, quantityText } from "../text";
import { panelClasses } from "./panel";

/** Where a holding opens: the asset page for the quoted ones, the details in the Carteira for the others. */
const holdingHref = (h: Holding) => (isQuoted(h.class) && h.symbol ? assetPath(h.class as QuotedClass, h.symbol) : `/investimentos/carteira?abrir=${h.id}`);

type Mover = { holding: Holding; ratio: number };

/** "Destaques": what went up and down the most in the person's own portfolio, today or since it was bought, as one list in two parts. */
export function Highlights({ holdings, hidden, className }: { holdings: Holding[]; hidden: boolean; className?: string }) {
  const [mode, setMode] = useState<MoverMode>("day");
  const { up, down } = portfolioMovers(holdings, mode);
  const day = mode === "day";
  return (
    <section aria-labelledby="highlights-title" className={cx(panelClasses, "flex flex-col p-5 sm:p-6", className)}>
      <div className="flex items-center justify-between gap-3">
        <h2 id="highlights-title" className="text-[17px] font-semibold tracking-tight text-ink">
          Destaques
        </h2>
        <SegmentedControl
          label="Período dos destaques"
          size="sm"
          value={mode}
          onChange={setMode}
          options={[
            { value: "day", label: "Hoje" },
            { value: "total", label: "Total" },
          ]}
        />
      </div>
      <p className="mt-1 text-[13.5px] text-ink-muted">{day ? "Variação do preço desde o último fechamento." : "Quanto cada um rendeu desde a compra."}</p>

      {up.length || down.length ? (
        <div className="@container mt-3 flex flex-col">
          {up.length ? <Part title="Maiores altas" items={up} mode={mode} hidden={hidden} /> : null}
          {down.length ? <Part title="Maiores quedas" items={down} mode={mode} hidden={hidden} /> : null}
        </div>
      ) : (
        <p className="mt-4 rounded-2xl bg-surface-muted px-4 py-3.5 text-[14px] text-ink-muted">
          {day ? "Os preços de hoje ainda não mexeram na sua carteira." : "Nenhum investimento está acima ou abaixo do que custou."}
        </p>
      )}

      <Link href="/investimentos/carteira" className="mt-auto inline-flex items-center gap-1.5 self-start rounded-lg pt-4 text-[14.5px] font-semibold text-accent-text hover:underline hover:underline-offset-4">
        Ver carteira completa
        <ArrowRightIcon aria-hidden="true" className="size-4.5" />
      </Link>
    </section>
  );
}

function Part({ title, items, mode, hidden }: { title: string; items: Mover[]; mode: MoverMode; hidden: boolean }) {
  return (
    <section aria-label={title} className="pt-3">
      <h3 className="text-[13px] font-medium text-ink-subtle">{title}</h3>
      <ul className="mt-1 divide-y divide-line">
        {items.map((item) => (
          <Row key={item.holding.id} {...item} mode={mode} hidden={hidden} />
        ))}
      </ul>
    </section>
  );
}

/** One holding: its mark and code, how much and at what price, then what it is worth and how it moved. */
function Row({ holding: h, ratio, mode, hidden }: Mover & { mode: MoverMode; hidden: boolean }) {
  const quoted = isQuoted(h.class) && h.symbol !== null;
  const Arrow = ratio < 0 ? ArrowDownLeftIcon : ArrowUpRightIcon;
  // Bought today: the price moved, but this position did not live that move yet.
  const boughtToday = mode === "day" && h.day_cents === 0;
  const cents = mode === "day" ? (h.day_cents ?? 0) : h.result_cents;
  // In a narrow list the quantity alone; the price joins it when the list itself is wide enough, whatever the screen.
  const detail = quoted ? holdingDetail(h) : CLASS_INFO[h.class].title;
  const short = quoted ? quantityText(h.class, h.quantity, h.symbol) : detail;
  return (
    <li>
      <Link href={holdingHref(h)} className="-mx-2 flex items-center gap-3 rounded-xl px-2 py-2.5 transition-colors hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-focus">
        <AssetMark assetClass={h.class} symbol={h.symbol} name={h.name} size={36} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] leading-5 font-semibold text-ink">{quoted ? h.symbol : h.name}</span>
          <span className="num block truncate text-[13px] leading-5 text-ink-muted">
            <span className="@sm:hidden">{short}</span>
            <span className="hidden @sm:inline">{detail}</span>
          </span>
        </span>
        <span className="num shrink-0 text-right">
          <span className="block text-[15px] leading-5 font-semibold text-ink">{maskedMoney(h.value_cents, hidden)}</span>
          <span className={cx("inline-flex items-center gap-0.5 text-[13px] leading-5 font-semibold", changeTone(ratio))}>
            <Arrow aria-hidden="true" className="size-3.5" />
            <span className="sr-only">{mode === "day" ? "Hoje: " : "Desde a compra: "}</span>
            {changeText(ratio)}
            {boughtToday ? null : <span className="hidden font-medium @sm:inline">&nbsp;({maskedSigned(cents, hidden)})</span>}
          </span>
        </span>
      </Link>
    </li>
  );
}
