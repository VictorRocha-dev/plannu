"use client";

import { useWriteGuard } from "@/components/ui/WriteAccess";
import { ChevronLeftIcon, ChevronRightIcon } from "@/components/icons";
import Link from "next/link";
import { useState, useTransition, type ReactNode } from "react";
import { detailBlockClasses, detailLinkClasses, RegistryPage } from "@/components/common/Registry";
import { InstitutionMark } from "@/components/finance/InstitutionMark";
import { Button } from "@/components/ui/Button";
import { notify } from "@/components/ui/Toaster";
import { monthLabel, type IsoDate } from "@/domain/dates";
import { invoiceStatus, type InvoiceStatus } from "@/domain/invoice";
import { formatBRL } from "@/domain/money";
import type { CardSummary, Invoice } from "@/domain/types";
import { cx } from "@/lib/cx";
import { archiveCardAction } from "@/server/api/accounts-actions";
import { ImportStatementButton } from "@/features/statement-import/ImportStatementButton";
import { CardDialog } from "./CardDialog";

const STATUS: Record<InvoiceStatus, { label: string; className: string }> = {
  paid: { label: "Paga", className: "bg-success-soft text-success" },
  open: { label: "Aberta", className: "bg-accent-soft text-accent-text" },
  closed: { label: "Fechada", className: "bg-signal-soft text-signal-text" },
  overdue: { label: "Atrasada", className: "bg-danger-soft text-danger" },
  future: { label: "Futura", className: "bg-surface-muted text-ink-muted" },
};

export function CardDetailView({ card, invoices, year, today }: { card: CardSummary; invoices: Invoice[]; year: number; today: IsoDate }) {
  const [editing, setEditing] = useState(false);
  const [pending, start] = useTransition();
  const archived = Boolean(card.archived);
  const cycle = { closingDay: card.closing_day, dueDay: card.due_day };
  const ofYear = invoices.filter((i) => i.month.startsWith(`${year}-`));
  const years = invoices.map((i) => Number(i.month.slice(0, 4)));

  const blocked = useWriteGuard();
  const archive = () => {
    if (blocked()) return;
    start(async () => {
      const r = await archiveCardAction(card.id, !archived);
      if (r.ok) notify.success(archived ? "Cartão desarquivado." : "Cartão arquivado.");
      else notify.error(r.error);
    });
  };

  return (
    <RegistryPage back={{ href: "/cartoes", label: "Cartões" }}>
      <div className="space-y-5">
        <section className={detailBlockClasses}>
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
            <div className="flex min-w-0 items-center gap-4">
              <InstitutionMark shape="square" institution={card.institution} color={card.color} name={card.name} size={52} />
              <div className="min-w-0">
                <h1 className="truncate text-[22px] leading-8 font-semibold tracking-tight text-ink">{card.name.trim()}</h1>
                <p className="text-[14px] text-ink-muted">
                  {archived ? "Arquivado" : "Cartão manual"} · Fecha dia {card.closing_day} · Vence dia {card.due_day}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {archived ? null : <ImportStatementButton target={{ type: "card", id: card.id }} />}
              <Button onClick={() => setEditing(true)}>Editar</Button>
              <Button variant={archived ? "secondary" : "dangerOutline"} disabled={pending} onClick={archive}>
                {archived ? "Desarquivar" : "Arquivar"}
              </Button>
            </div>
          </div>
          <div className="mt-6 flex flex-wrap items-end justify-between gap-5 border-t border-line pt-6">
            <div>
              <p className="text-[14px] text-ink-muted">Fatura atual</p>
              <p className="num mt-1 text-[28px] leading-9 font-semibold tracking-tight text-ink">{formatBRL(-(card.current_total_cents + card.current_paid_cents))}</p>
              <Link href={`/cartoes/${card.id}?fatura=${card.current_invoice}`} className={cx(detailLinkClasses, "mt-2 inline-block")}>
                Ver fatura
              </Link>
            </div>
            <p className="text-[15px] text-ink-muted">
              Limite disponível de <strong className="num font-semibold text-ink">{formatBRL(card.available_cents)}</strong>
            </p>
          </div>
        </section>

        <section className={detailBlockClasses}>
          <h2 className="mb-3 text-[18px] font-semibold tracking-tight text-ink">Todas as faturas</h2>
          {ofYear.length ? (
            <ul>
              {ofYear.map((i) => {
                const status = STATUS[invoiceStatus({ invoice: i.month, card: cycle, totalCents: i.total_cents, paidCents: i.paid_cents, today })];
                return (
                  <li key={i.month} className="border-b border-line last:border-b-0">
                    <Link href={`/cartoes/${card.id}?fatura=${i.month}`} className="-mx-3 flex min-h-13 items-center gap-3 rounded-xl px-3 py-2.5 text-[15px] hover:bg-surface-muted">
                      <span className="min-w-0 truncate text-ink">{monthLabel(i.month)}</span>
                      <span className={cx("shrink-0 rounded-lg px-2 py-0.5 text-[13px] font-medium", status.className)}>{status.label}</span>
                      <span className="num ml-auto shrink-0 font-semibold text-ink">{formatBRL(-i.total_cents)}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="py-6 text-[15px] text-ink-muted">Nenhuma fatura em {year}.</p>
          )}
          <nav aria-label="Ano das faturas" className="mt-4 -ml-2 flex items-center gap-1 text-[15px] font-medium text-ink-muted">
            <YearLink cardId={card.id} year={year - 1} label="Ano anterior" enabled={years.some((y) => y < year)} icon={<ChevronLeftIcon aria-hidden="true" className="size-5" />} />
            <span className="num min-w-12 text-center" aria-live="polite">
              {year}
            </span>
            <YearLink cardId={card.id} year={year + 1} label="Próximo ano" enabled={years.some((y) => y > year)} icon={<ChevronRightIcon aria-hidden="true" className="size-5" />} />
          </nav>
        </section>
      </div>
      <CardDialog open={editing} card={card} onClose={() => setEditing(false)} />
    </RegistryPage>
  );
}

function YearLink({ cardId, year, label, enabled, icon }: { cardId: string; year: number; label: string; enabled: boolean; icon: ReactNode }) {
  const box = "grid size-10 place-items-center rounded-xl";
  if (!enabled) return <span className={cx(box, "opacity-35")}>{icon}</span>;
  return (
    <Link href={`/cartoes/${cardId}/detalhes?ano=${year}`} scroll={false} replace aria-label={label} className={cx(box, "hover:bg-surface-muted hover:text-ink")}>
      {icon}
    </Link>
  );
}
