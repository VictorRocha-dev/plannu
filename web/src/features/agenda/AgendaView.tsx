"use client";

import { ChevronLeftIcon, ChevronRightIcon, PlusIcon, PrinterIcon } from "@/components/icons";
import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { pageClasses, pageTitleClasses, panelClasses } from "@/components/layout/Page";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { notify } from "@/components/ui/Toaster";
import { addMonths, MONTH_NAMES, monthOf, parseYm, type IsoDate, type YearMonth } from "@/domain/dates";
import { formatBRL } from "@/domain/money";
import { weekdayOf } from "@/domain/quick-add";
import type { Transaction } from "@/domain/types";
import { PayInvoiceDialog } from "@/features/cards/PayInvoiceDialog";
import { TransactionDrawer } from "@/features/transactions/TransactionDrawer";
import { cx } from "@/lib/cx";
import { plural } from "@/lib/text";
import type { Appointment } from "@/server/api/agenda";
import { deleteAppointmentAction } from "@/server/api/agenda-actions";
import type { AgendaItem } from "@/server/api/invoices";
import { AppointmentDrawer, type AppointmentDraft } from "./AppointmentDrawer";
import { filterOf, groupByDay, monthName, REPEAT_LABELS, summarize, WEEKDAY_NAMES, type CalendarItem, type Filter } from "./calendar";
import { AgendaActionsProvider, DOT, type AgendaActions } from "./ItemDetails";
import { CompactMonth, DayList, MonthGrid } from "./MonthCalendar";
import { QuickAddBar } from "./QuickAddBar";

const FILTERS: [Filter, string][] = [
  ["appointments", "Compromissos"],
  ["bills", "Contas e faturas"],
  ["income", "Receitas previstas"],
  ["done", "Concluídos"],
];

/** "‹ Dezembro de 2026 ›"; the label goes back to this month. */
function MonthPager({ month, today }: { month: YearMonth; today: IsoDate }) {
  const { year, month: m } = parseYm(month);
  const href = (target: YearMonth) => (target === monthOf(today) ? "/agenda" : `/agenda?mes=${target}`);
  const arrow = "grid size-10 place-items-center rounded-xl text-ink-muted transition-colors hover:bg-ink/5 hover:text-ink print:hidden";
  return (
    <nav aria-label="Mês" className="flex items-center gap-1">
      <Link href={href(addMonths(month, -1))} scroll={false} aria-label="Mês anterior" className={arrow}>
        <ChevronLeftIcon aria-hidden="true" className="size-5" />
      </Link>
      <Link href="/agenda" scroll={false} title="Voltar para o mês atual" aria-live="polite" className="flex h-10 items-center rounded-xl px-2 text-[16px] font-semibold text-ink transition-colors hover:bg-ink/5">
        {MONTH_NAMES[m - 1]} de {year}
      </Link>
      <Link href={href(addMonths(month, 1))} scroll={false} aria-label="Próximo mês" className={arrow}>
        <ChevronRightIcon aria-hidden="true" className="size-5" />
      </Link>
    </nav>
  );
}

function SummaryItem({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="min-w-0 py-4 sm:px-6 sm:py-1 sm:first:pl-0">
      <p className="text-[14px] text-ink-muted">{label}</p>
      <p className="num mt-1 text-[19px] leading-7 font-semibold tracking-tight text-ink">{value}</p>
      <p className="mt-0.5 text-[14px] text-ink-subtle">{note}</p>
    </div>
  );
}

function DeleteAppointmentDialog({ appointment, onClose }: { appointment: Appointment; onClose: () => void }) {
  const [pending, start] = useTransition();
  const series = appointment.repeat !== "none";
  const confirm = () =>
    start(async () => {
      const r = await deleteAppointmentAction(appointment.id);
      if (!r.ok) return void notify.error(r.error);
      notify.success(series ? "Série excluída." : "Compromisso excluído.");
      onClose();
    });
  return (
    <Dialog
      writes
      open
      alert
      size="sm"
      onClose={onClose}
      title={series ? "Excluir a série?" : "Excluir compromisso?"}
      description={
        series
          ? `“${appointment.title}” se repete (${REPEAT_LABELS[appointment.repeat].toLowerCase()}). Todas as datas serão excluídas, inclusive as que já passaram.`
          : `“${appointment.title}” sairá da agenda.`
      }
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="danger" loading={pending} onClick={confirm}>
            {series ? "Excluir série" : "Excluir"}
          </Button>
        </>
      }
    />
  );
}

/** Month calendar of appointments, bills, card bills and expected incomes. */
export function AgendaView({ month, items, today }: { month: YearMonth; items: CalendarItem[]; today: IsoDate }) {
  const [shown, setShown] = useState<Record<Filter, boolean>>({ appointments: true, bills: true, income: true, done: true });
  const [draft, setDraft] = useState<AppointmentDraft | null>(null);
  const [deleting, setDeleting] = useState<Appointment | null>(null);
  const [paying, setPaying] = useState<AgendaItem | null>(null);
  const [transaction, setTransaction] = useState<Transaction | null>(null);

  const summary = useMemo(() => summarize(items, month, today), [items, month, today]);
  const byDay = useMemo(() => groupByDay(items.filter((i) => shown[filterOf(i)])), [items, shown]);
  const actions = useMemo<AgendaActions>(
    () => ({
      today,
      createOn: (date) => setDraft({ date }),
      openTransaction: setTransaction,
      payInvoice: setPaying,
      editAppointment: (appointment) => setDraft({ appointment }),
      deleteAppointment: setDeleting,
    }),
    [today],
  );
  const showAppointments = () => setShown((s) => ({ ...s, appointments: true }));

  const next = summary.today.appointments[0];
  const name = monthName(month);

  return (
    <AgendaActionsProvider value={actions}>
      <div className={pageClasses}>
        <section className={panelClasses}>
          <header className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-3 max-sm:justify-between max-sm:gap-x-1">
            <h1 className={pageTitleClasses}>Agenda</h1>
            <MonthPager month={month} today={today} />
            <Button variant="primary" icon={PlusIcon} className="ml-auto max-sm:w-full print:hidden" onClick={() => setDraft({ date: today })}>
              Novo compromisso
            </Button>
          </header>

          <section aria-label="Resumo" className="mb-5 rounded-2xl bg-surface-muted px-5 py-1 sm:py-5">
            <div className="grid divide-line max-sm:divide-y sm:grid-cols-3 sm:divide-x">
              <SummaryItem
                label={`Hoje, ${WEEKDAY_NAMES[weekdayOf(today)].toLowerCase()}, ${Number(today.slice(8))}`}
                value={`${plural(summary.today.appointments.length, "compromisso", "compromissos")}, ${plural(summary.today.bills, "conta vence", "contas vencem")}`}
                note={next ? `${next.source.time} ${next.title}` : "Nenhum compromisso pendente hoje"}
              />
              <SummaryItem label={`Ainda a pagar em ${name}`} value={formatBRL(summary.toPay.cents)} note={summary.toPay.count ? plural(summary.toPay.count, "conta ou fatura", "contas e faturas") : "Nenhuma conta pendente"} />
              <SummaryItem label={`A receber em ${name}`} value={formatBRL(summary.toReceive.cents)} note={summary.toReceive.count ? plural(summary.toReceive.count, "receita prevista", "receitas previstas") : "Nenhuma receita prevista pendente"} />
            </div>
          </section>

          <section aria-label="Calendário">
            <QuickAddBar today={today} onAdded={showAppointments} />

            <div className="mt-4 mb-5 flex flex-wrap items-center gap-2 max-sm:-mx-5 max-sm:flex-nowrap max-sm:overflow-x-auto max-sm:px-5 max-sm:[scrollbar-width:none] print:hidden">
              {FILTERS.map(([filter, label]) => {
                const on = shown[filter];
                return (
                  <button
                    key={filter}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setShown({ ...shown, [filter]: !on })}
                    className={cx("flex h-10 items-center gap-2 rounded-xl border px-3.5 text-[14px] font-medium whitespace-nowrap transition-colors max-sm:h-11 max-sm:shrink-0 max-sm:px-3", on ? "border-line-strong text-ink hover:bg-surface-muted" : "border-line text-ink-subtle line-through hover:text-ink")}
                  >
                    <span aria-hidden="true" className={cx("size-2 rounded-full", DOT[filter], !on && "opacity-40")} />
                    {label}
                    <span className="num text-ink-subtle">{summary.counts[filter]}</span>
                  </button>
                );
              })}
              <Button variant="ghost" size="sm" icon={PrinterIcon} className="ml-auto max-sm:hidden" onClick={() => window.print()}>
                Imprimir
              </Button>
            </div>

            <MonthGrid month={month} byDay={byDay} className="hidden md:block print:block" />
            <div className="md:hidden print:hidden">
              <CompactMonth month={month} byDay={byDay} />
              <DayList month={month} byDay={byDay} className="mt-3" />
            </div>
          </section>
        </section>
      </div>

      {draft ? <AppointmentDrawer draft={draft} today={today} onClose={() => setDraft(null)} onSaved={showAppointments} /> : null}
      {deleting ? <DeleteAppointmentDialog appointment={deleting} onClose={() => setDeleting(null)} /> : null}
      {paying?.card_id ? <PayInvoiceDialog open onClose={() => setPaying(null)} cardId={paying.card_id} month={monthOf(paying.date)} owedCents={paying.owed_cents} /> : null}
      <TransactionDrawer transaction={transaction} onClose={() => setTransaction(null)} today={today} />
    </AgendaActionsProvider>
  );
}
