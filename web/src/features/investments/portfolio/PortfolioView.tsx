"use client";

import { useState } from "react";
import { Block } from "@/components/common/Card";
import { ChevronDownIcon, ChevronUpIcon, FileDownIcon, PlusIcon } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { SearchInput } from "@/components/ui/Field";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { Select } from "@/components/ui/Select";
import { type AssetClass } from "@/domain/investments";
import { formatAmount } from "@/domain/money";
import { formatPercent } from "@/lib/format";
import { cx } from "@/lib/cx";
import type { Holding, Portfolio } from "@/server/api/investments";
import { CLASS_INFO, CLASS_ORDER } from "../classes";
import { HoldingDrawer } from "../HoldingDrawer";
import { useInvestmentsArea } from "../InvestmentsShell";
import { classShares, filterHoldings, openHoldings, sectorOf, sectorShares, SORTS, type SortKey } from "../portfolio-view";
import { ShareDonut, ShareList, type ShareItem } from "../ShareDonut";
import { changeText, changeTone, maskedMoney, maskedSigned, resultShare } from "../text";
import { useHiddenValues } from "../useHiddenValues";
import { HoldingRow } from "./HoldingRow";

type Tab = "assets" | "classes" | "sectors";

const ALL = "all";

/** "Carteira": every investment, by kind, to search, filter and sort; and how the money is split by kind and by sector. */
export function PortfolioView({ portfolio, initialOpen }: { portfolio: Portfolio; initialOpen: string | null }) {
  const { accounts, today, openAdd, openImport } = useInvestmentsArea();
  const [hidden] = useHiddenValues();
  const [tab, setTab] = useState<Tab>("assets");
  const [openId, setOpenId] = useState<string | null>(initialOpen);
  const open = openHoldings(portfolio);
  const closed = portfolio.holdings.filter((h) => h.closed);
  const share = resultShare(portfolio.result_cents, portfolio.cost_cents);
  const holding = portfolio.holdings.find((h) => h.id === openId) ?? null;

  return (
    <div className="flex flex-col gap-5">
      <Block>
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
          <div className="min-w-0">
            <p className="text-[15px] text-ink-muted">Total na carteira</p>
            <p className="num text-[30px] leading-10 font-semibold tracking-tight text-ink sm:text-[34px] sm:leading-11">
              <span className="mr-2 text-[17px] font-normal text-ink-muted">R$</span>
              {hidden ? "•••••" : formatAmount(portfolio.value_cents)}
            </p>
            <p className="num text-[14.5px] text-ink-muted">
              <span className={cx("font-semibold", changeTone(portfolio.result_cents))}>
                {share !== null ? `${changeText(share)} ` : ""}
                {hidden ? "" : `(${maskedSigned(portfolio.result_cents, hidden)})`}
              </span>{" "}
              desde a compra, antes dos impostos
            </p>
          </div>
          <SegmentedControl
            label="Ver a carteira por"
            value={tab}
            onChange={setTab}
            className="max-sm:flex max-sm:w-full max-sm:*:flex-1"
            options={[
              { value: "assets", label: "Ativos" },
              { value: "classes", label: "Categorias" },
              { value: "sectors", label: "Setores" },
            ]}
          />
        </div>
      </Block>

      {!open.length ? (
        <Block>
          <div className="flex flex-col items-center py-6 text-center">
            <p className="text-[16px] font-semibold text-ink">Nenhum investimento em aberto</p>
            <p className="mt-1 text-[14.5px] text-ink-muted">{closed.length ? "Os encerrados estão logo abaixo." : "Os que você adicionar aparecem aqui."}</p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <Button variant="primary" icon={PlusIcon} onClick={() => openAdd()}>
                Novo investimento
              </Button>
              <Button icon={FileDownIcon} onClick={openImport}>
                Importar da B3
              </Button>
            </div>
          </div>
        </Block>
      ) : tab === "assets" ? (
        <Assets holdings={open} total={portfolio.value_cents} hidden={hidden} onOpen={setOpenId} />
      ) : (
        <Shares items={tab === "classes" ? classShares(open) : sectorShares(open)} noun={tab === "classes" ? ["categoria", "categorias"] : ["setor", "setores"]} total={portfolio.value_cents} hidden={hidden} />
      )}

      {closed.length ? <Closed holdings={closed} hidden={hidden} onOpen={setOpenId} /> : null}
      <HoldingDrawer holding={holding} portfolio={portfolio} accounts={accounts} today={today} onClose={() => setOpenId(null)} />
    </div>
  );
}

function Assets({ holdings, total, hidden, onOpen }: { holdings: Holding[]; total: number; hidden: boolean; onOpen: (id: string) => void }) {
  const { openAdd } = useInvestmentsArea();
  const [text, setText] = useState("");
  const [assetClass, setAssetClass] = useState<AssetClass | null>(null);
  const [sector, setSector] = useState<string | null>(null);
  const [sort, setSort] = useState<SortKey>("value");
  const classes = CLASS_ORDER.filter((c) => holdings.some((h) => h.class === c));
  const sectors = [...new Set(holdings.map(sectorOf))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const shown = filterHoldings(holdings, { text, assetClass, sector, sort });
  // Grouped by class in the usual order; any other order is one list, or the groups would hide it.
  const groups: { assetClass: AssetClass | null; items: Holding[]; value: number }[] =
    sort === "value"
      ? classes
          .map((c) => ({ assetClass: c, items: shown.filter((h) => h.class === c), value: holdings.filter((h) => h.class === c).reduce((sum, h) => sum + h.value_cents, 0) }))
          .filter((g) => g.items.length)
          .sort((a, b) => b.value - a.value)
      : shown.length
        ? [{ assetClass: null, items: shown, value: 0 }]
        : [];
  const filtered = Boolean(text.trim() || assetClass || sector);

  return (
    <Block>
      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <SearchInput label="Buscar na carteira" placeholder="Buscar na carteira…" value={text} onChange={setText} className="flex-1" autoComplete="off" />
          <Button variant="soft" icon={PlusIcon} aria-label="Novo investimento" onClick={() => openAdd()} className="max-sm:w-11 max-sm:px-0">
            <span className="max-sm:hidden">Adicionar</span>
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select
            variant="filter"
            label="Categoria"
            options={[{ value: ALL, label: "Todas" }, ...classes.map((c) => ({ value: c, label: CLASS_INFO[c].title }))]}
            value={assetClass ?? ALL}
            onChange={(v) => setAssetClass(v === ALL ? null : (v as AssetClass))}
          />
          <Select variant="filter" label="Setor" options={[{ value: ALL, label: "Todos" }, ...sectors.map((s) => ({ value: s, label: s }))]} value={sector ?? ALL} onChange={(v) => setSector(v === ALL ? null : v)} />
          <Select variant="filter" label="Ordenar" options={(Object.keys(SORTS) as SortKey[]).map((k) => ({ value: k, label: SORTS[k] }))} value={sort} onChange={(v) => setSort(v as SortKey)} />
        </div>
      </div>

      <p role="status" className="sr-only">
        {filtered ? `${shown.length} ${shown.length === 1 ? "investimento encontrado" : "investimentos encontrados"}` : ""}
      </p>
      {groups.length ? (
        <div className="mt-4 flex flex-col gap-4">
          {groups.map((g) => (
            <section key={g.assetClass ?? "all"} aria-label={g.assetClass ? CLASS_INFO[g.assetClass].title : SORTS[sort]}>
              {g.assetClass ? (
                <h3 className="num flex items-baseline justify-between gap-3 border-b border-line pb-2 text-[13.5px] font-semibold text-ink-muted">
                  <span>
                    {CLASS_INFO[g.assetClass].short} · {formatPercent(Math.round((g.value / Math.max(1, total)) * 1000) / 1000)}
                  </span>
                  <span>{maskedMoney(g.value, hidden)}</span>
                </h3>
              ) : null}
              <ul className="divide-y divide-line">
                {g.items.map((h) => (
                  <HoldingRow key={h.id} holding={h} hidden={hidden} onOpen={() => onOpen(h.id)} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      ) : (
        <div className="mt-4 rounded-2xl bg-surface-muted px-4 py-8 text-center">
          <p className="text-[15px] font-semibold text-ink">Nada encontrado</p>
          <p className="mt-1 text-[14px] text-ink-muted">Tente outro nome ou limpe os filtros.</p>
          <Button
            size="sm"
            className="mt-3"
            onClick={() => {
              setText("");
              setAssetClass(null);
              setSector(null);
            }}
          >
            Limpar filtros
          </Button>
        </div>
      )}
    </Block>
  );
}

function Shares({ items, noun, total, hidden }: { items: ShareItem[]; noun: [string, string]; total: number; hidden: boolean }) {
  const [active, setActive] = useState<string | null>(null);
  const shown = items.find((i) => i.key === active);
  return (
    <Block>
      <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[240px_minmax(0,1fr)] lg:items-center lg:gap-12">
        <ShareDonut
          items={items}
          noun={noun}
          total={total}
          hidden={hidden}
          active={active}
          onActive={setActive}
          center={
            shown ? (
              <>
                <span className="max-w-[8.5rem] truncate text-[13px] leading-5 text-ink-muted">{shown.label}</span>
                <span className="text-[26px] leading-8 font-semibold tracking-tight text-ink">{formatPercent(Math.round(shown.share * 1000) / 1000)}</span>
                <span className="text-[12.5px] leading-5 text-ink-muted">{maskedMoney(shown.value_cents, hidden)}</span>
              </>
            ) : undefined
          }
        />
        <ShareList items={items} hidden={hidden} active={active} onActive={setActive} />
      </div>
    </Block>
  );
}

/** Investments with nothing left, folded by default. */
function Closed({ holdings, hidden, onOpen }: { holdings: Holding[]; hidden: boolean; onOpen: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <Block
      title={`Encerrados (${holdings.length})`}
      className={cx(!open && "[&>header]:mb-0")}
      actions={
        <Button size="sm" variant="ghost" icon={open ? ChevronUpIcon : ChevronDownIcon} aria-expanded={open} className="-mr-2" onClick={() => setOpen(!open)}>
          {open ? "Recolher" : "Ver"}
        </Button>
      }
    >
      {open ? (
        <ul className="-mt-2 divide-y divide-line">
          {holdings.map((h) => (
            <HoldingRow key={h.id} holding={h} hidden={hidden} onOpen={() => onOpen(h.id)} />
          ))}
        </ul>
      ) : null}
    </Block>
  );
}
