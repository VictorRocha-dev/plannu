"use client";

import { ChevronLeftIcon, ChevronRightIcon, EllipsisVerticalIcon, FileDownIcon, FileTextIcon, PrinterIcon, PanelRightIcon, ColumnsIcon } from "@/components/icons";
import Link from "next/link";
import { useState } from "react";
import { InstitutionMark } from "@/components/finance/InstitutionMark";
import { useLookup } from "@/components/finance/RefsContext";
import { Button } from "@/components/ui/Button";
import { Tooltip } from "@/components/ui/Tooltip";
import { addMonths, brDate, monthLabel, shortDate, type YearMonth } from "@/domain/dates";
import { invoiceClosingDate, invoiceDueDate, type InvoiceStatus } from "@/domain/invoice";
import { formatAmount, formatBRL } from "@/domain/money";
import type { Card, Transaction } from "@/domain/types";
import { cx } from "@/lib/cx";
import { ActionMenu, roundButtonClasses } from "../transactions/ActionMenu";
import { StatementImportDialog } from "../statement-import/StatementImportDialog";
import { DeleteTransactionDialog } from "../transactions/DeleteTransactionDialog";
import type { InvoiceFigures } from "./InvoiceBreakdown";
import { InvoicePaymentDialog } from "./InvoicePaymentDialog";

export type InvoiceLayout = "side" | "top";

type Props = {
  card: Card;
  month: YearMonth;
  figures: InvoiceFigures;
  status: InvoiceStatus;
  payments: Transaction[];
  layout: InvoiceLayout;
  onToggleLayout: () => void;
  onPay: () => void;
  onExport: () => void;
};

const PILLS: Partial<Record<InvoiceStatus, { label: string; className: string }>> = {
  paid: { label: "Paga", className: "bg-success-soft text-success" },
  closed: { label: "Fechada", className: "bg-signal-soft text-signal-text" },
  overdue: { label: "Atrasada", className: "bg-danger-soft text-danger" },
};

const dayMonth = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}`;

/** Card, month pager, totals, due dates and payments of a bill: a column at the side or a block on top of the list. */
export function InvoiceSummary(props: Props) {
  const { card, month, figures, status, payments, layout, onPay } = props;
  const cycle = { closingDay: card.closing_day, dueDay: card.due_day };
  const closing = invoiceClosingDate(month, cycle);
  const due = invoiceDueDate(month, cycle);
  const settled = status === "paid" && figures.paidCents > 0;
  const pill = status === "paid" && !settled ? undefined : PILLS[status];
  const value = formatBRL(settled ? figures.paidCents : figures.totalCents);
  const facts = [
    ["Saldo anterior", formatBRL(figures.previousCents)],
    ["Lançamentos", formatBRL(figures.itemsCents)],
    ["Fechamento", brDate(closing)],
    ["Vencimento", brDate(due)],
  ];
  const pillTag = pill ? <span className={cx("rounded-full px-2.5 py-1 text-[13px] font-semibold", pill.className)}>{pill.label}</span> : null;
  // Partial payments and differences passed on to the next bill.
  const note =
    figures.owedCents > 0 && figures.paidCents > 0
      ? `Pago ${formatBRL(figures.paidCents)} · falta ${formatBRL(figures.owedCents)}`
      : figures.movedCents
        ? `${figures.movedCents > 0 ? "Restante" : "Crédito"} de ${formatBRL(Math.abs(figures.movedCents))} passou para a próxima fatura`
        : null;

  if (layout === "top") {
    return (
      <section aria-label="Resumo da fatura" className="rounded-3xl bg-surface-muted px-4 py-3.5 sm:px-5">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <CardHeading card={card} size={44} />
          <MonthPager card={card} month={month} className="gap-1" />
          <div className="ml-auto flex items-center gap-1.5">
            <LayoutToggle {...props} />
            <InvoiceMenu {...props} />
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 max-lg:border-t max-lg:border-line max-lg:pt-3">
          <p className="num text-[24px] font-semibold tracking-tight text-ink">{value}</p>
          {pillTag}
          <dl className="flex flex-wrap gap-x-4 gap-y-1 text-[13.5px]">
            {facts.map(([label, text]) => (
              <div key={label} className="flex gap-1.5">
                <dt className="text-ink-muted">{label}</dt>
                <dd className="num font-semibold text-ink">{text}</dd>
              </div>
            ))}
          </dl>
          {figures.owedCents > 0 ? (
            <Button variant="primary" size="sm" className="ml-auto rounded-xl max-sm:w-full" onClick={onPay}>
              Pagar fatura
            </Button>
          ) : null}
        </div>
        {note ? <p className="num mt-1.5 text-[13px] text-ink-muted">{note}</p> : null}
        {payments.length ? <Payments payments={payments} className="mt-5 px-1 pb-2 sm:px-5" /> : null}
      </section>
    );
  }

  return (
    <section aria-label="Resumo da fatura" className="flex min-w-0 flex-col gap-3">
      <div className="mb-1.5 flex min-h-9 items-center justify-between gap-2">
        <CardHeading card={card} size={48} />
        <LayoutToggle {...props} />
      </div>
      <MonthPager card={card} month={month} caption className="justify-between rounded-2xl bg-surface-muted px-1.5 py-1" />
      <div className="rounded-3xl bg-surface-muted p-5">
        <div className="flex min-h-8 items-center justify-between gap-2">
          <h2 className="text-[14px] text-ink-muted">{settled ? "Valor total pago" : "Fatura total"}</h2>
          <div className="flex items-center gap-3">
            {pillTag}
            <InvoiceMenu {...props} />
          </div>
        </div>
        <p className="num mt-1.5 text-[28px] leading-tight font-semibold tracking-tight text-ink">{value}</p>
        <p className="num mt-1 text-[13px] text-ink-muted">{settled ? `Vencimento em ${dayMonth(due)}` : `Fecha em ${dayMonth(closing)} · vence em ${dayMonth(due)}`}</p>
        {note ? <p className="num mt-1 text-[13px] text-ink-muted">{note}</p> : null}
        <dl className="mt-3 grid grid-cols-2 overflow-hidden rounded-2xl bg-surface">
          {facts.map(([label, text], i) => (
            <div key={label} className={cx("min-w-0 border-line px-3.5 py-3", i % 2 === 0 && "border-r", i < 2 && "border-b")}>
              <dt className="text-[13px] text-ink-muted">{label}</dt>
              <dd className="num text-[13.5px] font-semibold text-ink">{text}</dd>
            </div>
          ))}
        </dl>
        {figures.owedCents > 0 ? (
          <Button variant="primary" className="mt-3 w-full" onClick={onPay}>
            Pagar fatura
          </Button>
        ) : null}
      </div>
      {payments.length ? <Payments payments={payments} className="rounded-3xl bg-surface-muted p-5" /> : null}
    </section>
  );
}

function CardHeading({ card, size }: { card: Card; size: number }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <InstitutionMark shape="square" institution={card.institution} color={card.color} name={card.name} size={size} />
      <div className="min-w-0">
        <h1 className="truncate text-[15.5px] leading-tight font-semibold text-ink">{card.name.trim()}</h1>
        <p className="text-[12.5px] whitespace-nowrap text-ink-muted">
          Cartão manual ·{" "}
          <Link href={`/cartoes/${card.id}/detalhes`} className="hover:text-ink hover:underline">
            configurar
          </Link>
        </p>
      </div>
    </div>
  );
}

function MonthPager({ card, month, caption = false, className }: { card: Card; month: YearMonth; caption?: boolean; className?: string }) {
  const arrow = (delta: number, label: string, children: React.ReactNode) => (
    <Link href={`/cartoes/${card.id}?fatura=${addMonths(month, delta)}`} scroll={false} aria-label={label} className="grid size-10 shrink-0 place-items-center rounded-full text-ink-muted hover:text-ink print:hidden">
      {children}
    </Link>
  );
  return (
    <nav aria-label="Faturas" className={cx("flex items-center", className)}>
      {arrow(-1, "Fatura anterior", <ChevronLeftIcon aria-hidden="true" className="size-5" />)}
      <p className="text-center">
        {caption ? <span className="block text-[12px] leading-tight text-ink-muted">Fatura</span> : null}
        <span className="block text-[15px] leading-tight font-semibold text-ink">{monthLabel(month)}</span>
      </p>
      {arrow(1, "Próxima fatura", <ChevronRightIcon aria-hidden="true" className="size-5" />)}
    </nav>
  );
}

function LayoutToggle({ layout, onToggleLayout }: Props) {
  const label = layout === "side" ? "Mostrar resumo no topo" : "Mostrar resumo na lateral";
  return (
    <Tooltip content={label}>
      <button type="button" aria-label={label} onClick={onToggleLayout} className="grid size-10 shrink-0 place-items-center rounded-full text-ink-muted hover:bg-accent-soft hover:text-ink max-lg:hidden print:hidden">
        {layout === "side" ? <ColumnsIcon aria-hidden="true" className="size-5" /> : <PanelRightIcon aria-hidden="true" className="size-5" />}
      </button>
    </Tooltip>
  );
}

function InvoiceMenu({ card, onExport }: Props) {
  const [importing, setImporting] = useState(false);
  return (
    <>
      <ActionMenu
        trigger={
          <button type="button" aria-label="Opções da fatura" className={cx(roundButtonClasses, "print:hidden")}>
            <EllipsisVerticalIcon aria-hidden="true" className="size-5" />
          </button>
        }
        actions={[
          { label: "Exportar para planilhas", icon: FileDownIcon, onSelect: onExport },
          // The menu closes before the (blocking) print dialog opens.
          { label: "Imprimir", icon: PrinterIcon, onSelect: () => setTimeout(() => window.print(), 100) },
          { label: "Importar extrato", icon: FileTextIcon, onSelect: () => setImporting(true) },
        ]}
      />
      {importing ? <StatementImportDialog target={{ type: "card", id: card.id }} onClose={() => setImporting(false)} /> : null}
    </>
  );
}

function Payments({ payments, className }: { payments: Transaction[]; className?: string }) {
  const refs = useLookup();
  const [editing, setEditing] = useState<Transaction | null>(null);
  const [deleting, setDeleting] = useState<Transaction | null>(null);
  return (
    <div className={className}>
      <h2 className="text-[13.5px] text-ink-muted">Pagamentos</h2>
      <ul className="mt-2 flex flex-col gap-3">
        {payments.map((p) => (
          <li key={p.id} className="grid grid-cols-[1fr_auto] gap-x-3 text-[13.5px]">
            <span className="num text-ink">{shortDate(p.date)}</span>
            <span className="num text-right font-medium text-ink">{formatAmount(p.amount_cents)}</span>
            <span className="truncate text-[13px] text-ink-muted">{refs.account(p.account_id)?.name ?? "Conta arquivada"}</span>
            <span className="flex justify-end gap-3 text-[13px] print:hidden">
              <button type="button" onClick={() => setEditing(p)} className="font-semibold text-accent-text hover:underline">
                Editar
              </button>
              <button type="button" onClick={() => setDeleting(p)} className="text-ink-muted hover:text-danger">
                Excluir
              </button>
            </span>
          </li>
        ))}
      </ul>
      <InvoicePaymentDialog payment={editing} onClose={() => setEditing(null)} />
      <DeleteTransactionDialog transaction={deleting} onClose={() => setDeleting(null)} />
    </div>
  );
}
