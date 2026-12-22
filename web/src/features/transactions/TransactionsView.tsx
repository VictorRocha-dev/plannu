"use client";

import { EllipsisVerticalIcon, FileDownIcon, FileTextIcon, ListIcon, PrinterIcon, RowsIcon } from "@/components/icons";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { isId } from "@/domain/ids";
import { MonthNav } from "@/components/common/MonthNav";
import { pageClasses } from "@/components/layout/Page";
import { useLookup } from "@/components/finance/RefsContext";
import { Tooltip } from "@/components/ui/Tooltip";
import { shortDate, type IsoDate, type YearMonth } from "@/domain/dates";
import { formatBRL } from "@/domain/money";
import type { Transaction } from "@/domain/types";
import { StatementImportDialog } from "@/features/statement-import/StatementImportDialog";
import { useStoredState } from "@/hooks/useStoredState";
import type { Origin } from "@/server/api/transactions";
import type { ListOrder } from "@/server/api/preferences";
import { ActionMenu, roundButtonClasses } from "./ActionMenu";
import { BulkBar, SelectButton, useSelection } from "./BulkSelection";
import { downloadCsv, transactionsCsv } from "./csv";
import { categoryGroups, FilterBar, FilterMenu, tagGroups } from "./FilterBar";
import { NewTransactionMenu } from "./NewTransactionMenu";
import { accountInView, groupByDate } from "./totals";
import { TotalsBar } from "./TotalsBar";
import { TransactionDrawer } from "./TransactionDrawer";
import { TransactionRow } from "./TransactionRow";

/** The account or card filtered alone, to open the import with it chosen. */
const importTarget = (origin: string[]): Origin | null => {
  const m = origin.length === 1 ? /^([ac])(.+)$/.exec(origin[0]) : null;
  return m && isId(m[2]) ? { type: m[1] === "a" ? "account" : "card", id: m[2] } : null;
};

type Filters = { origin: string[]; types: string[]; categories: string[]; tags: string[]; search: string };

const TYPE_GROUPS = [
  {
    options: [
      { value: "expense", label: "Despesas" },
      { value: "income", label: "Receitas" },
      { value: "transfer", label: "Transferências" },
    ],
  },
];

type Props = {
  month: YearMonth;
  rows: Transaction[];
  filters: Filters;
  today: string;
  order: ListOrder;
  /** Balance at the end of each day of the month; null when the preference is off. */
  balances: Record<IsoDate, number> | null;
};

/** Lançamentos of a month. `rows` come filtered by the URL params (see `listedTransactions` for what is left out). */
export function TransactionsView({ month, rows, filters, today, order, balances }: Props) {
  const refs = useLookup();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const selection = useSelection();
  const [view, setView] = useStoredState<"compact" | "detailed">("yf-transactions-view", "compact");
  const [openId, setOpenId] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  const account = accountInView(filters.origin);
  const newestFirst = groupByDate(rows);
  const groups = order === "asc" ? newestFirst.reverse() : newestFirst;
  const hasFilters = Boolean(filters.origin.length || filters.types.length || filters.categories.length || filters.tags.length || filters.search);
  const compact = view === "compact";

  const setParam = (key: string, value: string[] | string) => {
    const next = new URLSearchParams(params.toString());
    const text = String(value);
    if (text) next.set(key, text);
    else next.delete(key);
    const query = next.toString();
    router.push(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };
  const clearFilters = () => router.push(params.has("mes") ? `${pathname}?mes=${month}` : pathname, { scroll: false });
  const exportCsv = () => downloadCsv(`lancamentos-${month}.csv`, transactionsCsv(groups.flatMap(([, items]) => items), refs));

  return (
    <div className={pageClasses}>
      <h1 className="sr-only">Lançamentos</h1>
      <section className="rounded-3xl border border-line bg-surface px-3 pt-4 sm:px-3.5 sm:pt-[18px]">
        <div className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-2 px-1 max-[350px]:gap-x-1 sm:px-2.5 md:grid-cols-[1fr_auto_1fr] print:block">
          <div className="print:hidden">
            <NewTransactionMenu />
          </div>
          <MonthNav month={month} className="justify-center max-md:order-last max-md:col-span-2" />
          <div className="flex items-center justify-end gap-1.5 max-[350px]:gap-1 sm:gap-2.5 print:hidden">
            <SelectButton selection={selection} />
            <Tooltip content="Modo de visualização">
              <button type="button" aria-label={`Modo de visualização: ${compact ? "compacto" : "com categorias"}`} onClick={() => setView(compact ? "detailed" : "compact")} className={roundButtonClasses}>
                {compact ? <ListIcon aria-hidden="true" className="size-5" /> : <RowsIcon aria-hidden="true" className="size-5" />}
              </button>
            </Tooltip>
            <ActionMenu
              trigger={
                <button type="button" aria-label="Mais opções" className={roundButtonClasses}>
                  <EllipsisVerticalIcon aria-hidden="true" className="size-5" />
                </button>
              }
              actions={[
                // The menu closes before the (blocking) print dialog opens.
                { label: "Imprimir", icon: PrinterIcon, onSelect: () => setTimeout(() => window.print(), 100) },
                { label: "Exportar para arquivo", icon: FileDownIcon, onSelect: exportCsv },
                { label: "Importar extrato", icon: FileTextIcon, onSelect: () => setImporting(true) },
              ]}
            />
          </div>
        </div>

        <div className="mt-3.5 px-1 sm:px-2">
          <FilterBar key={filters.search} active={hasFilters} onClear={clearFilters} search={filters.search} onSearch={(term) => setParam("q", term)}>
            <FilterMenu
              label="Origem"
              allLabel="Todas contas/cartões"
              groups={[
                { label: "Contas", options: refs.accounts.map((a) => ({ value: `a${a.id}`, label: a.name.trim() })) },
                { label: "Cartões", options: refs.cards.map((c) => ({ value: `c${c.id}`, label: c.name.trim() })) },
              ]}
              value={filters.origin}
              onChange={(v) => setParam("origem", v)}
            />
            <FilterMenu label="Tipo" allLabel="Todos os tipos" groups={TYPE_GROUPS} value={filters.types} onChange={(v) => setParam("tipo", v)} />
            <FilterMenu label="Categorias" allLabel="Todas as categorias" search groups={categoryGroups(refs.categories)} value={filters.categories.map(String)} onChange={(v) => setParam("cat", v)} />
            <FilterMenu label="Tags" allLabel="Todas as tags" search groups={tagGroups(refs.tags)} value={filters.tags.map(String)} onChange={(v) => setParam("tag", v)} />
          </FilterBar>
        </div>

        <BulkBar selection={selection} rows={rows} />

        {groups.length === 0 ? (
          <div className="px-4 py-20 text-center">
            <p className="text-[15px] font-semibold text-ink">Nenhum lançamento {hasFilters ? "com esses filtros" : "neste mês"}.</p>
            <p className="mt-1 text-[14px] text-ink-muted">Use o botão “Lançamento” ou as teclas D, R e T.</p>
          </div>
        ) : (
          <div className="pt-3 pb-6">
            {groups.map(([date, items]) => (
              <section key={date} aria-label={shortDate(date)}>
                <h2 className="flex items-center gap-2 px-2 pt-5 pb-2 text-[14px] text-ink-muted after:h-px after:flex-1 after:bg-line sm:px-[22px]">{shortDate(date)}</h2>
                <ul>
                  {items.map((t) => (
                    <TransactionRow
                      key={t.id}
                      transaction={t}
                      today={today}
                      account={account}
                      detailed={!compact}
                      selecting={selection.active}
                      selected={selection.ids.has(t.id)}
                      onPress={() => (selection.active ? selection.toggle(t.id) : setOpenId(t.id))}
                    />
                  ))}
                </ul>
                {balances && !hasFilters ? (
                  <p className="flex justify-end gap-2 pt-2 pr-10 text-[14px] text-ink-muted sm:pr-14">
                    Saldo do dia <span className="num font-semibold text-info">{formatBRL(balances[date])}</span>
                  </p>
                ) : null}
              </section>
            ))}
          </div>
        )}

        <TotalsBar rows={rows} account={account} />
      </section>
      <TransactionDrawer transaction={rows.find((t) => t.id === openId) ?? null} onClose={() => setOpenId(null)} today={today} />
      {importing ? <StatementImportDialog target={importTarget(filters.origin)} onClose={() => setImporting(false)} /> : null}
    </div>
  );
}
