"use client";

import { useWriteGuard } from "@/components/ui/WriteAccess";
import { Popover } from "@ark-ui/react/popover";
import { Portal } from "@ark-ui/react/portal";
import { TrashIcon, XIcon } from "@/components/icons";
import Link from "next/link";
import { createContext, useContext, useRef, useState, useTransition, type ReactNode } from "react";
import { useLookup } from "@/components/finance/RefsContext";
import { Button, buttonClasses } from "@/components/ui/Button";
import { notify } from "@/components/ui/Toaster";
import { monthOf, type IsoDate } from "@/domain/dates";
import { formatBRL } from "@/domain/money";
import type { Transaction } from "@/domain/types";
import { cx } from "@/lib/cx";
import { setPaidAction } from "@/server/api/transactions-actions";
import type { Appointment } from "@/server/api/agenda";
import { setAppointmentDoneAction } from "@/server/api/agenda-actions";
import type { AgendaItem } from "@/server/api/invoices";
import { longDayLabel, REPEAT_LABELS, shortValue, statusText, type CalendarItem, type ItemGroup } from "./calendar";

/** What the details can open; the screen owns the drawers and dialogs. */
export type AgendaActions = {
  today: IsoDate;
  createOn: (date: IsoDate) => void;
  openTransaction: (transaction: Transaction) => void;
  payInvoice: (invoice: AgendaItem) => void;
  editAppointment: (appointment: Appointment) => void;
  deleteAppointment: (appointment: Appointment) => void;
};

const ActionsContext = createContext<AgendaActions | null>(null);
export const AgendaActionsProvider = ActionsContext.Provider;

export function useAgendaActions() {
  const actions = useContext(ActionsContext);
  if (!actions) throw new Error("useAgendaActions needs AgendaActionsProvider");
  return actions;
}

/** Text color, orange and amber: three tones that stay apart in both themes. */
export const DOT: Record<ItemGroup | "done", string> = { appointments: "bg-ink", bills: "bg-highlight", income: "bg-signal", done: "border border-ink-subtle" };
const SOFT: Record<ItemGroup, string> = { appointments: "bg-ink/6 dark:bg-ink/12", bills: "bg-accent-soft", income: "bg-signal-soft" };
const RING: Record<ItemGroup, string> = { appointments: "data-[state=open]:ring-ink/40", bills: "data-[state=open]:ring-highlight/60", income: "data-[state=open]:ring-signal/60" };
const TYPE_TONE: Record<ItemGroup, string> = { appointments: "bg-ink/6 text-ink", bills: "bg-accent-soft text-accent-text", income: "bg-signal-soft text-signal-text" };

const typeLabel = (item: CalendarItem) => (item.kind === "appointment" ? "Compromisso" : item.source.kind === "invoice" ? "Fatura do cartão" : item.group === "income" ? "Receita prevista" : "Conta a pagar");

const PILL_SIZES = {
  /** Calendar cell: up to two lines, dot on the first. */
  cell: "gap-1.5 rounded-lg px-2 py-1.5 text-[13px] leading-[17px]",
  /** Phone list and day dialog: a full tap target. */
  row: "gap-2.5 rounded-xl px-3.5 py-3 text-[15px] leading-5",
};

/** Colored pill of one item: dot, value (or time) and name. */
export function itemPillClasses(item: CalendarItem, size: keyof typeof PILL_SIZES = "cell") {
  return cx(
    "flex w-full min-w-0 items-start text-left text-ink ring-1 ring-transparent transition",
    "hover:brightness-[.97] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus dark:hover:brightness-125",
    item.done ? "bg-ink/6 text-ink-muted" : SOFT[item.group],
    item.done ? "data-[state=open]:ring-line-strong" : RING[item.group],
    PILL_SIZES[size],
  );
}

export function ItemPillContent({ item }: { item: CalendarItem }) {
  return (
    <>
      {/* One line tall, so the dot sits on the first line of a wrapped name. */}
      <span aria-hidden="true" className="flex h-[1lh] shrink-0 items-center">
        <span className={cx("size-[7px] rounded-full", DOT[item.done ? "done" : item.group])} />
      </span>
      <span className="line-clamp-2 min-w-0 break-words print:line-clamp-none">
        <strong className="num mr-1 font-semibold whitespace-nowrap">{item.kind === "money" ? shortValue(item.cents) : item.source.time}</strong> <span className={cx(item.done && "line-through decoration-ink-subtle")}>{item.title}</span>
        {item.done ? <span className="sr-only"> (concluído)</span> : null}
      </span>
    </>
  );
}

const softButton = "bg-accent-soft text-accent-text";

const isLink = (text: string) => /^https?:\/\//i.test(text);

/** Facts and actions of one item. `onLeave` closes the layer that shows it. */
export function ItemDetails({ item, title, onLeave }: { item: CalendarItem; title: ReactNode; onLeave: () => void }) {
  const actions = useAgendaActions();
  const refs = useLookup();
  const [pending, start] = useTransition();
  const late = item.kind === "money" && item.date < actions.today;

  const blocked = useWriteGuard();
  const toggle = () => {
    if (blocked()) return;
    start(async () => {
      const r = item.kind === "appointment" ? await setAppointmentDoneAction(item.source.id, item.date, !item.done) : await setPaidAction(item.source.transaction!.id, true);
      if (!r.ok) return void notify.error(r.error);
      onLeave();
    });
  };
  const leaveTo = (open: () => void) => () => {
    onLeave();
    open();
  };

  // The account the money leaves or enters; for a card bill, the one set to pay it.
  const accountId = item.kind === "appointment" ? null : item.source.kind === "invoice" ? (refs.card(item.source.card_id)?.payment_account_id ?? null) : (item.source.transaction?.account_id ?? null);
  const accountName = refs.account(accountId)?.name.trim();

  return (
    <div>
      <div className="flex min-h-7 items-center pr-9">
        <span className={cx("rounded-lg px-2.5 py-1.5 text-[13px] leading-none font-semibold", TYPE_TONE[item.group])}>{typeLabel(item)}</span>
      </div>
      <div className="mt-3 text-[17px] leading-6 font-semibold break-words text-ink">{title}</div>
      <p className="mt-0.5 text-[14px] text-ink-muted">
        {longDayLabel(item.date)}
        {item.kind === "appointment" ? `, às ${item.source.time}` : ""}
      </p>
      {accountName ? <p className="mt-0.5 text-[14px] text-ink-subtle">{accountName}</p> : null}
      {item.kind === "appointment" ? (
        <>
          {item.source.location ? (
            <p className="mt-0.5 text-[14px] break-words text-ink-subtle">
              {isLink(item.source.location) ? (
                <a href={item.source.location} target="_blank" rel="noreferrer" className="text-info underline underline-offset-2">
                  {item.source.location}
                </a>
              ) : (
                item.source.location
              )}
            </p>
          ) : null}
          {item.source.repeat !== "none" ? <p className="mt-0.5 text-[14px] text-ink-subtle">{REPEAT_LABELS[item.source.repeat]}</p> : null}
        </>
      ) : (
        <p className="num mt-2 text-[24px] leading-8 font-semibold tracking-tight text-ink">{formatBRL(item.cents)}</p>
      )}
      <p className={cx("mt-1 text-[14px] font-semibold", late ? "text-danger" : "text-ink-muted")}>{statusText(item, actions.today)}</p>

      <div className="mt-4 flex gap-2">
        {item.kind === "appointment" ? (
          <>
            <Button size="sm" variant={item.done ? "ghost" : "primary"} className={cx("flex-1", item.done && softButton)} loading={pending} onClick={toggle}>
              {item.done ? "Reabrir" : "Concluir"}
            </Button>
            <Button size="sm" variant="ghost" className={cx("flex-1", softButton)} onClick={leaveTo(() => actions.editAppointment(item.source))}>
              Editar
            </Button>
            <Button size="sm" variant="ghost" icon={TrashIcon} aria-label="Excluir compromisso" className="text-danger" onClick={leaveTo(() => actions.deleteAppointment(item.source))} />
          </>
        ) : item.source.kind === "invoice" ? (
          <>
            <Button size="sm" variant="primary" className="flex-1" onClick={leaveTo(() => actions.payInvoice(item.source))}>
              Pagar fatura
            </Button>
            <Link href={`/cartoes/${item.source.card_id}?fatura=${monthOf(item.date)}`} className={buttonClasses("ghost", "sm", cx("flex-1", softButton))}>
              Ver fatura
            </Link>
          </>
        ) : (
          <>
            <Button size="sm" variant="primary" className="flex-1" loading={pending} onClick={toggle}>
              {item.group === "income" ? "Marcar como recebida" : "Marcar como paga"}
            </Button>
            <Button size="sm" variant="ghost" className={cx("flex-1", softButton)} onClick={leaveTo(() => actions.openTransaction(item.source.transaction!))}>
              Ver detalhes
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

/** An item that opens its details anchored to itself. */
export function ItemPopover({ item, className, children }: { item: CalendarItem; className: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const leave = () => {
    // Focus goes back to the item first, so a drawer opened from here returns it there when it closes.
    trigger.current?.focus();
    setOpen(false);
  };
  return (
    <Popover.Root open={open} onOpenChange={(d) => setOpen(d.open)} positioning={{ placement: "bottom-start", gutter: 4, overflowPadding: 12 }} lazyMount unmountOnExit>
      <Popover.Trigger ref={trigger} className={className}>{children}</Popover.Trigger>
      <Portal>
        <Popover.Positioner>
          <Popover.Content className="relative w-[22rem] max-w-[calc(100vw-1.5rem)] rounded-2xl border border-line bg-surface-raised p-5 text-ink shadow-popover outline-none data-[state=open]:animate-[yv-rise_.18s_cubic-bezier(.21,1.02,.73,1)]">
            <ItemDetails item={item} title={<Popover.Title>{item.title}</Popover.Title>} onLeave={leave} />
            <Popover.CloseTrigger aria-label="Fechar" className="absolute top-3.5 right-3.5 grid size-9 place-items-center rounded-lg text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink">
              <XIcon aria-hidden="true" className="size-5" />
            </Popover.CloseTrigger>
          </Popover.Content>
        </Popover.Positioner>
      </Portal>
    </Popover.Root>
  );
}
