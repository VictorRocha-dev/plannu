import { useState } from "react";
import { PencilIcon, PlusIcon } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { brDate, type IsoDate } from "@/domain/dates";
import { isQuoted, type AssetClass, type FixedProduct } from "@/domain/investments";
import { formatBRL } from "@/domain/money";
import type { MarketAsset, QuotedClass } from "@/server/api/market-types";
import { AssetMark } from "../AssetMark";
import { CLASS_INFO, PRODUCT_NAMES, PRODUCT_ORDER } from "../classes";
import { entryTitle, entryTotal, newEntry, type Entry } from "../entry";
import { MarketList } from "../MarketList";
import { quantityText, yieldText } from "../text";
import { EntryDialog } from "./EntryDialog";

type Props = {
  assetClass: AssetClass;
  entries: Entry[];
  bank: string | null;
  today: IsoDate;
  /** Steps after this one, the review included. */
  remaining: number;
  onSave: (entry: Entry) => void;
  onRemove: (key: string) => void;
};

const NOUNS: Record<AssetClass, string> = { fixed: "investimento", fund: "fundo", stock: "ação", fii: "fundo", etf: "ETF", bdr: "BDR", crypto: "moeda" };
const NOUNS_MANY: Record<AssetClass, string> = { fixed: "investimentos", fund: "fundos", stock: "ações", fii: "fundos", etf: "ETFs", bdr: "BDRs", crypto: "moedas" };

/** What the person already has of one kind: picked from the market list, or typed for fixed income and funds. Can be skipped. */
export function ClassStep({ assetClass, entries, bank, today, remaining, onSave, onRemove }: Props) {
  const [editing, setEditing] = useState<{ entry: Entry; isNew: boolean } | null>(null);
  const quoted = isQuoted(assetClass);
  const many = NOUNS_MANY[assetClass];
  const after = remaining <= 1 ? "Depois, é só conferir." : `Depois desta, faltam ${remaining} passos.`;

  const openAsset = (asset: MarketAsset) => {
    const known = entries.find((e) => e.asset?.symbol === asset.symbol);
    setEditing(known ? { entry: known, isNew: false } : { entry: newEntry(assetClass, today, bank, { asset }), isNew: true });
  };
  const openNew = (patch: Partial<Entry> = {}) => setEditing({ entry: newEntry(assetClass, today, bank, patch), isNew: true });

  return (
    <>
      <p className="-mt-2 text-[15px] leading-relaxed text-ink-muted">
        {quoted ? `Toque nas ${many} que você já tem para dizer quantas e por quanto.` : assetClass === "fixed" ? "Escolha o tipo e conte quanto aplicou e como rende." : "Conte o nome e quanto você aplicou."} Ainda não tem? É só pular. {after}
      </p>

      {entries.length ? (
        <section aria-label={`${CLASS_INFO[assetClass].title} adicionados`}>
          <h3 className="text-[14px] font-semibold text-ink">
            {entries.length === 1 ? `1 ${NOUNS[assetClass]}` : `${entries.length} ${many}`} · {formatBRL(entries.reduce((sum, e) => sum + entryTotal(e), 0))}
          </h3>
          <ul className="num mt-2 divide-y divide-line rounded-2xl bg-surface-muted px-3">
            {entries.map((e) => (
              <li key={e.key} className="flex items-center gap-3 py-2.5">
                <AssetMark assetClass={e.class} symbol={e.asset?.symbol ?? null} name={entryTitle(e)} size={36} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] leading-6 font-semibold text-ink">{entryTitle(e)}</p>
                  <p className="truncate text-[13.5px] leading-5 text-ink-muted">
                    {quoted ? quantityText(e.class, e.quantity ?? 0, e.asset?.symbol ?? null) : e.class === "fixed" ? yieldText({ index: e.index, rate: e.rate ?? 0, maturity: null }) : "Fundo"} · {formatBRL(entryTotal(e))} · {brDate(e.date)}
                  </p>
                </div>
                <IconButton size="sm" label={`Editar ${entryTitle(e)}`} icon={PencilIcon} onClick={() => setEditing({ entry: e, isNew: false })} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {quoted ? (
        <MarketList
          assetClass={assetClass as QuotedClass}
          onPick={openAsset}
          maxHeight="min(24rem, 52dvh)"
          tag={(asset) => (entries.some((e) => e.asset?.symbol === asset.symbol) ? <span className="rounded-full bg-accent-soft px-2 py-px text-[12px] leading-5 font-semibold text-accent-text">Adicionada</span> : null)}
        />
      ) : assetClass === "fixed" ? (
        <div role="group" aria-label="Tipo de renda fixa">
          <p className="mb-2 text-[14px] font-medium text-ink">{entries.length ? "Adicionar outro" : "O que você tem?"}</p>
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {PRODUCT_ORDER.map((product: FixedProduct) => (
              <li key={product}>
                <button
                  type="button"
                  onClick={() => openNew({ product })}
                  className="flex h-full min-h-12 w-full items-center gap-2 rounded-xl border border-line px-3 py-2.5 text-left text-[14px] font-medium text-ink transition-colors hover:border-line-strong hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                >
                  <PlusIcon aria-hidden="true" className="size-4 shrink-0 text-ink-subtle" />
                  {PRODUCT_NAMES[product]}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <Button variant="soft" icon={PlusIcon} className="self-start" onClick={() => openNew()}>
          {entries.length ? "Adicionar outro fundo" : "Adicionar um fundo"}
        </Button>
      )}

      {editing ? (
        <EntryDialog
          key={editing.entry.key}
          entry={editing.entry}
          isNew={editing.isNew}
          bank={bank}
          today={today}
          onClose={() => setEditing(null)}
          onSave={(entry) => {
            onSave(entry);
            setEditing(null);
          }}
          onRemove={() => {
            onRemove(editing.entry.key);
            setEditing(null);
          }}
        />
      ) : null}
    </>
  );
}
