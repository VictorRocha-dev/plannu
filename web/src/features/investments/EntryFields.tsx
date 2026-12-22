import Link from "next/link";
import type { Ref } from "react";
import { ChartLineIcon } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { DateField } from "@/components/ui/DateField";
import { TextField } from "@/components/ui/Field";
import { MoneyField } from "@/components/ui/MoneyField";
import { isQuoted } from "@/domain/investments";
import type { IsoDate } from "@/domain/dates";
import type { MarketAsset, QuotedClass } from "@/server/api/market-types";
import { AssetMark } from "./AssetMark";
import { assetPath, CLASS_INFO } from "./classes";
import { dateProblem, type Entry } from "./entry";
import { FixedFields } from "./FixedFields";
import { MarketList } from "./MarketList";
import { QuotedFields } from "./QuotedFields";

type Props = {
  entry: Entry;
  onChange: (patch: Partial<Entry>) => void;
  today: IsoDate;
  /** The asset cannot be swapped (editing one already in the list). */
  lockAsset?: boolean;
  /** "Ver gráfico" beside the asset, leaving the form. */
  onChart?: () => void;
  firstRef?: Ref<HTMLInputElement>;
};

/** The fields of one investment of any kind: the paper and its price, how a fixed income yields, or the name of a fund. */
export function EntryFields({ entry, onChange, today, lockAsset = false, onChart, firstRef }: Props) {
  const problem = entry.date ? dateProblem(entry, today) : null;
  const date = (
    <DateField
      label={entry.class === "fixed" || entry.class === "fund" ? "Data em que investiu" : "Data da compra"}
      value={entry.date}
      onChange={(value) => onChange({ date: value })}
      error={problem ?? undefined}
      hint={entry.date < today && isQuoted(entry.class) ? "O preço oferecido é o do fechamento desse dia." : undefined}
      className="sm:max-w-xs"
    />
  );

  if (isQuoted(entry.class)) {
    const assetClass = entry.class as QuotedClass;
    if (!entry.asset) return <MarketList assetClass={assetClass} onPick={(asset) => onChange({ asset, price: null })} maxHeight="min(22rem, 46dvh)" autoFocus />;
    return (
      <>
        <AssetCard asset={entry.asset} onSwap={lockAsset ? undefined : () => onChange({ asset: null, price: null })} onChart={onChart} />
        {date}
        <QuotedFields assetClass={assetClass} symbol={entry.asset.symbol} date={entry.date} today={today} quantity={entry.quantity} price={entry.price} onChange={onChange} quantityRef={firstRef} />
      </>
    );
  }

  if (entry.class === "fixed") {
    return (
      <>
        <FixedFields
          product={entry.product}
          index={entry.index}
          rate={entry.rate}
          maturity={entry.maturity}
          name={entry.name}
          onChange={(patch) => onChange(patch.name === undefined ? patch : { ...patch, named: true })}
          nameHint="Sugerido pelo tipo e pelo banco. Pode mudar."
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <MoneyField label="Valor investido" value={entry.amount} onChange={(amount) => onChange({ amount })} hint="O que você aplicou, sem o rendimento." />
          {date}
        </div>
      </>
    );
  }

  return (
    <>
      <TextField ref={firstRef} label="Nome do fundo" value={entry.name} autoComplete="off" maxLength={80} onChange={(e) => onChange({ name: e.target.value, named: true })} hint="Como aparece no app do banco ou da corretora." />
      <div className="grid gap-4 sm:grid-cols-2">
        <MoneyField label="Valor investido" value={entry.amount} onChange={(amount) => onChange({ amount })} hint="Quanto vale hoje você informa depois." />
        {date}
      </div>
    </>
  );
}

/** The asset picked, with its sector, and the way to another one. */
function AssetCard({ asset, onSwap, onChart }: { asset: MarketAsset; onSwap?: () => void; onChart?: () => void }) {
  const detail = [CLASS_INFO[asset.class].title, asset.sector && asset.sector !== "Outros" ? `Setor: ${asset.sector}` : null].filter(Boolean).join(" · ");
  return (
    <div className="flex items-center gap-3.5 rounded-2xl bg-surface-muted px-4 py-3">
      <AssetMark assetClass={asset.class} symbol={asset.symbol} name={asset.name} size={44} />
      <div className="min-w-0 flex-1">
        <p className="text-[15.5px] leading-6 font-semibold text-ink">{asset.symbol}</p>
        <p className="truncate text-[14px] leading-5 text-ink-muted">{asset.name}</p>
        <p className="truncate text-[13px] leading-5 text-ink-subtle">{detail}</p>
      </div>
      <div className="-mr-2 flex shrink-0 flex-col items-end sm:flex-row sm:items-center">
        {onChart ? (
          <Link href={assetPath(asset.class, asset.symbol)} onClick={onChart} className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-[13.5px] font-semibold text-accent-text hover:bg-surface max-sm:h-10">
            <ChartLineIcon aria-hidden="true" className="size-[18px]" />
            Ver gráfico
          </Link>
        ) : null}
        {onSwap ? (
          <Button size="sm" variant="ghost" className="text-accent-text!" aria-label={`Trocar ${asset.symbol}`} onClick={onSwap}>
            Trocar
          </Button>
        ) : null}
      </div>
    </div>
  );
}
