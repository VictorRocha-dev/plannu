"use client";

import { ListIcon, AlignLeftIcon } from "@/components/icons";
import { useState } from "react";
import { useLookup } from "@/components/finance/RefsContext";
import { pageClasses } from "@/components/layout/Page";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { notify } from "@/components/ui/Toaster";
import type { YearMonth } from "@/domain/dates";
import { invoiceStatus } from "@/domain/invoice";
import type { Card, Invoice, Transaction } from "@/domain/types";
import { useStoredState } from "@/hooks/useStoredState";
import { cx } from "@/lib/cx";
import { normalizeText } from "@/lib/text";
import { BulkBar, SelectButton, useSelection } from "../transactions/BulkSelection";
import { downloadCsv, transactionsCsv } from "../transactions/csv";
import { categoryGroups, FilterBar, FilterMenu, tagGroups } from "../transactions/FilterBar";
import { NewTransactionMenu } from "../transactions/NewTransactionMenu";
import { groupByDate } from "../transactions/totals";
import { invoiceFigures } from "./InvoiceBreakdown";
import { InvoiceCategories } from "./InvoiceCategories";
import { InvoiceItems } from "./InvoiceItems";
import { InvoiceSummary, type InvoiceLayout } from "./InvoiceSummary";
import { PayInvoiceDialog } from "./PayInvoiceDialog";

type Filters = { types: string[]; categories: string[]; tags: string[]; search: string };
const NO_FILTERS: Filters = { types: [], categories: [], tags: [], search: "" };

const TYPE_GROUPS = [
  {
    options: [
      { value: "expense", label: "Despesas" },
      { value: "income", label: "Receitas" },
    ],
  },
];

/** "Ver fatura": the summary of one card bill beside (or above) its purchases, as a list or by category. */
export function InvoiceView({ card, month, items, invoices, today }: { card: Card; month: YearMonth; items: Transaction[]; invoices: Invoice[]; today: string }) {
  const refs = useLookup();
  const selection = useSelection();
  const [layout, setLayout] = useStoredState<InvoiceLayout>("yf-invoice-layout", "side");
  const [view, setView] = useState<"list" | "categories">("list");
  const [filters, setFilters] = useState(NO_FILTERS);
  const [paying, setPaying] = useState(false);

  const purchases = items.filter((t) => t.type !== "invoice_payment");
  const payments = items.filter((t) => t.type === "invoice_payment");
  const figures = invoiceFigures(
    items,
    invoices.find((i) => i.month === month),
  );
  const status = invoiceStatus({
    invoice: month,
    card: { closingDay: card.closing_day, dueDay: card.due_day },
    totalCents: -figures.totalCents,
    paidCents: figures.paidCents + figures.movedCents,
    today,
  });

  const term = normalizeText(filters.search.trim());
  const inCategories = (id: string | null) => {
    const parent = refs.category(id)?.parent_id;
    return filters.categories.includes(String(id)) || Boolean(parent && filters.categories.includes(String(parent)));
  };
  const shown = purchases.filter(
    (t) =>
      (!filters.types.length || filters.types.includes(t.amount_cents > 0 ? "income" : "expense")) &&
      (!filters.categories.length || inCategories(t.category_id)) &&
      (!filters.tags.length || (t.tag_ids?.split(",") ?? []).some((id) => filters.tags.includes(id))) &&
      (!term || normalizeText(`${t.description} ${t.notes ?? ""}`).includes(term)),
  );
  const filtered = Boolean(filters.types.length || filters.categories.length || filters.tags.length || term);

  const toggleLayout = () => {
    const next = layout === "side" ? "top" : "side";
    setLayout(next);
    notify.success(next === "top" ? "Resumo no topo em todas as faturas." : "Resumo na lateral em todas as faturas.");
  };
  const exportCsv = () => downloadCsv(`fatura-${month}.csv`, transactionsCsv(groupByDate(view === "list" ? shown : purchases).flatMap(([, rows]) => rows), refs));

  return (
    <div className={pageClasses}>
      <section className={cx("rounded-3xl border border-line bg-surface p-4 sm:p-7", layout === "side" && "lg:grid lg:grid-cols-[290px_minmax(0,1fr)] lg:items-start lg:gap-8")}>
        <InvoiceSummary card={card} month={month} figures={figures} status={status} payments={payments} layout={layout} onToggleLayout={toggleLayout} onPay={() => setPaying(true)} onExport={exportCsv} />

        <div className={cx("min-w-0", layout === "side" ? "max-lg:mt-5" : "mt-4")}>
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 print:hidden">
            <NewTransactionMenu cardId={card.id} />
            <div className="flex items-center gap-1.5 sm:gap-3">
              <SelectButton selection={selection} onStart={() => setView("list")} />
              <SegmentedControl
                label="Visualização"
                size="sm"
                value={view}
                onChange={(next) => {
                  setView(next);
                  selection.stop();
                }}
                options={[
                  { value: "list", label: "Lista", leading: <ListIcon aria-hidden="true" className="size-[18px]" /> },
                  { value: "categories", label: "Categorias", leading: <AlignLeftIcon aria-hidden="true" className="size-[18px]" /> },
                ]}
              />
            </div>
          </div>

          {view === "categories" ? (
            <InvoiceCategories items={purchases} month={month} />
          ) : (
            <>
              <div className="mt-5">
                <FilterBar live active={filtered} onClear={() => setFilters(NO_FILTERS)} search={filters.search} onSearch={(search) => setFilters((f) => ({ ...f, search }))}>
                  <FilterMenu label="Tipo" allLabel="Todos os tipos" groups={TYPE_GROUPS} value={filters.types} onChange={(types) => setFilters((f) => ({ ...f, types }))} />
                  <FilterMenu label="Categorias" allLabel="Todas as categorias" search groups={categoryGroups(refs.categories)} value={filters.categories} onChange={(categories) => setFilters((f) => ({ ...f, categories }))} />
                  <FilterMenu label="Tags" allLabel="Todas as tags" search groups={tagGroups(refs.tags)} value={filters.tags} onChange={(tags) => setFilters((f) => ({ ...f, tags }))} />
                </FilterBar>
              </div>
              <BulkBar selection={selection} rows={shown} payable={false} />
              <InvoiceItems items={shown} month={month} today={today} selection={selection} emptyText={filtered ? "Nenhum lançamento com esses filtros." : "Nenhum lançamento nesta fatura."} />
            </>
          )}
        </div>
      </section>
      <PayInvoiceDialog key={`${month}-${figures.owedCents}`} open={paying} onClose={() => setPaying(false)} cardId={card.id} month={month} owedCents={figures.owedCents} />
    </div>
  );
}
