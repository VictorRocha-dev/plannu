"use client";

import { useWriteGuard } from "@/components/ui/WriteAccess";
import { Dialog as ArkDialog } from "@ark-ui/react/dialog";
import { Portal } from "@ark-ui/react/portal";
import { ChevronLeftIcon, ChevronRightIcon, CopyIcon, RepeatIcon, TrashIcon, XIcon } from "@/components/icons";
import Link from "next/link";
import { useEffect, useEffectEvent, useState, useTransition, type ReactNode } from "react";
import { AttachmentList } from "@/components/finance/attachments/AttachmentList";
import { savedItem } from "@/components/finance/attachments/files";
import { useComposer } from "@/components/finance/Composer";
import { FREE_ICON, FREE_NAME, PartMark } from "@/components/finance/PartMark";
import { useLookup, useRefs } from "@/components/finance/RefsContext";
import { canHavePlace } from "@/components/finance/transaction-form/budget-place";
import { Button, buttonClasses } from "@/components/ui/Button";
import { notify } from "@/components/ui/Toaster";
import { Tooltip } from "@/components/ui/Tooltip";
import { placeOfRow, type BudgetPlace, type BudgetPlan } from "@/domain/budget";
import { MONTH_NAMES, parseYm, type IsoDate } from "@/domain/dates";
import { formatAmount } from "@/domain/money";
import type { Periodicity } from "@/domain/schedule";
import type { Attachment, Transaction } from "@/domain/types";
import { cx } from "@/lib/cx";
import { setPaidAction } from "@/server/api/transactions-actions";
import { listAttachmentsAction } from "@/server/api/attachments-actions";
import { duplicateTransactionAction, transactionDetailsAction } from "@/server/api/transactions-actions";
import type { TransactionDetails } from "@/server/api/transactions";
import { DeleteTransactionDialog } from "./DeleteTransactionDialog";
import { TransactionMark } from "./TransactionBadges";

const TYPE_LABELS: Record<Transaction["type"], string> = { expense: "Despesa", income: "Receita", transfer: "Transferência", adjustment: "Ajuste de saldo", invoice_payment: "Pagamento de fatura" };
const PERIOD_LABELS: Record<Periodicity, string> = { daily: "diária", weekly: "semanal", biweekly: "quinzenal", monthly: "mensal", bimonthly: "bimestral", quarterly: "trimestral", semiannual: "semestral", yearly: "anual" };

const longDate = (date: IsoDate) => `${Number(date.slice(8, 10))} de ${MONTH_NAMES[Number(date.slice(5, 7)) - 1]} de ${date.slice(0, 4)}`;
const paidWord = (t: Transaction) => (t.type === "transfer" ? "realizada" : t.amount_cents > 0 ? "recebida" : "paga");

function statusOf(t: Transaction, today: IsoDate): { label: string; className: string } {
  // A card purchase is never paid or unpaid by itself: what is due is its bill.
  if (t.card_id && t.type !== "invoice_payment") {
    return { label: t.invoice_month ? `Fatura de ${MONTH_NAMES[parseYm(t.invoice_month).month - 1].toLowerCase()}` : "No cartão", className: "bg-surface-muted text-ink-muted" };
  }
  if (t.paid) return { label: t.type === "transfer" ? "Realizada" : t.amount_cents > 0 ? "Recebida" : "Paga", className: "bg-success-soft text-success" };
  if (t.date < today) return { label: "Atrasada", className: "bg-danger-soft text-danger" };
  return { label: `Vence em ${t.date.slice(8, 10)}/${t.date.slice(5, 7)}`, className: "bg-signal-soft text-signal-text" };
}

type Props = { transaction: Transaction | null; onClose: () => void; today: string };

/** Details of one lançamento in a right-side panel, with a pager over its series. Field rows open the edit dialog. */
export function TransactionDrawer({ transaction, onClose, today }: Props) {
  return transaction ? <DrawerPanel key={transaction.id} initial={transaction} onClose={onClose} today={today} /> : null;
}

function DrawerPanel({ initial, onClose, today }: { initial: Transaction; onClose: () => void; today: string }) {
  const lookup = useLookup();
  const refs = useRefs();
  const { edit } = useComposer();
  const [id, setId] = useState(initial.id);
  const [details, setDetails] = useState<TransactionDetails | null>(null);
  const [files, setFiles] = useState<{ transactionId: string; items: Attachment[]; error: string | null } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [pending, start] = useTransition();

  const receive = useEffectEvent((next: TransactionDetails | null) => {
    if (next) setDetails(next);
    else onClose(); // Deleted from the edit dialog.
  });
  // Every write refreshes the root layout, which hands out new `refs`: reading again keeps the panel current after an edit.
  useEffect(() => {
    let alive = true;
    void transactionDetailsAction(id).then((r) => {
      if (!alive) return;
      if (r.ok) receive(r.data);
      else notify.error(r.error);
    });
    void listAttachmentsAction(id).then((r) => alive && setFiles({ transactionId: id, items: r.ok ? r.data : [], error: r.ok ? null : r.error }));
    return () => {
      alive = false;
    };
  }, [id, refs]);

  // While the next occurrence loads, the one on screen stays.
  const t = details?.transaction ?? initial;
  const loading = t.id !== id;
  const payment = t.type === "invoice_payment";
  const status = statusOf(t, today);
  const category = lookup.category(t.category_id);
  const budget = canHavePlace(t) ? refs.budget : null;
  const accountName = (account: string | null) => lookup.account(account)?.name ?? "Conta arquivada";
  const cardName = lookup.card(t.card_id)?.name.trim() ?? "Cartão arquivado";
  const tags = (t.tag_ids?.split(",") ?? []).map((tag) => lookup.tag(tag)?.name).filter(Boolean).join(", ");
  // A bill payment is edited on its bill: the lançamento form would detach it from the card.
  const attachments = files?.transactionId === t.id ? files : null;
  // Amount, date and accounts of an investment's lançamento follow its move: they change in Investimentos.
  const invested = Boolean(t.investment_kind);
  const onEdit = payment ? undefined : () => edit({ ...t, attachment_count: attachments && !attachments.error ? attachments.items.length : t.id === initial.id ? initial.attachment_count : undefined });

  const blocked = useWriteGuard();
  const togglePaid = () => {
    if (blocked()) return;
    start(async () => {
      const r = await setPaidAction(t.id, !t.paid);
      if (!r.ok) notify.error(r.error);
    });
  };
  const duplicate = () => {
    if (blocked()) return;
    start(async () => {
      const r = await duplicateTransactionAction(t.id);
      if (!r.ok) {
        notify.error(r.error);
        return;
      }
      notify.success("Lançamento duplicado.");
      onClose();
    });
  };

  const pagerButton = "grid size-9 place-items-center rounded-lg text-ink-muted hover:text-ink disabled:opacity-35";
  const squareButton = "grid size-11 shrink-0 place-items-center rounded-xl bg-surface-muted transition-colors disabled:opacity-40";

  return (
    <ArkDialog.Root open onOpenChange={(d) => !d.open && onClose()} lazyMount unmountOnExit>
      <Portal>
        <ArkDialog.Backdrop className="fixed inset-0 z-50 bg-[var(--yv-overlay)] data-[state=open]:animate-[yv-fade_.2s_ease]" />
        <ArkDialog.Positioner className="fixed inset-0 z-50 flex justify-end sm:p-3.5">
          <ArkDialog.Content className="flex h-full w-full flex-col overflow-clip bg-surface text-ink shadow-overlay outline-none data-[state=open]:animate-[yv-side_.3s_cubic-bezier(.21,1.02,.73,1)] sm:max-w-[26rem] sm:rounded-3xl">
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 pt-6 pb-7">
              <div className="flex items-start justify-between gap-3">
                <span className="rounded-full bg-surface-muted px-2.5 py-1 text-[12.5px] font-medium text-ink-muted">{TYPE_LABELS[t.type]}</span>
                <ArkDialog.CloseTrigger aria-label="Fechar" className="-mt-1.5 -mr-2 grid size-10 shrink-0 place-items-center rounded-xl text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink">
                  <XIcon aria-hidden="true" className="size-5" />
                </ArkDialog.CloseTrigger>
              </div>
              <ArkDialog.Title className="mt-3 text-[18px] leading-snug font-semibold break-words">{t.description}</ArkDialog.Title>
              <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="num font-bold">
                  <span className="mr-1.5 text-[16px] font-semibold text-ink-muted">R$</span>
                  <span className="text-[30px] tracking-tight">{formatAmount(Math.abs(t.amount_cents))}</span>
                </span>
                <span className={cx("rounded-full px-2.5 py-1 text-[12.5px] font-semibold", status.className)}>{status.label}</span>
              </p>

              {t.series_id ? (
                <div className="mt-5 flex h-12 items-center justify-between rounded-xl bg-surface-muted px-0.5">
                  <button type="button" aria-label="Ocorrência anterior" disabled={loading || !details?.previous_id} onClick={() => details?.previous_id && setId(details.previous_id)} className={pagerButton}>
                    <ChevronLeftIcon aria-hidden="true" className="size-[18px]" />
                  </button>
                  <p aria-live="polite" className="flex items-center gap-2 text-[14px] font-semibold">
                    <RepeatIcon aria-hidden="true" className="size-[18px] text-ink-muted" />
                    {t.series_kind === "installment" ? `Parcela ${t.installment_number}/${t.installment_total}` : `${TYPE_LABELS[t.type]} fixa`}
                    {t.series_kind === "fixed" && details?.periodicity ? <span className="font-medium text-ink-muted">· {PERIOD_LABELS[details.periodicity]}</span> : null}
                  </p>
                  <button type="button" aria-label="Próxima ocorrência" disabled={loading || !details?.next_id} onClick={() => details?.next_id && setId(details.next_id)} className={pagerButton}>
                    <ChevronRightIcon aria-hidden="true" className="size-[18px]" />
                  </button>
                </div>
              ) : null}

              <div className={cx("mt-4 transition-opacity", loading && "opacity-60")}>
                {t.type === "transfer" || payment ? null : (
                  <Field label="Categoria" onEdit={onEdit}>
                    {category ? (
                      <span className="flex items-center justify-end gap-2">
                        <TransactionMark transaction={t} size={24} />
                        {category.name}
                      </span>
                    ) : null}
                  </Field>
                )}
                {budget ? <Field label="Orçamento" onEdit={onEdit}><PlaceName place={placeOfRow(t)} plan={budget} /></Field> : null}
                {t.card_id ? <Field label="Cartão" onEdit={onEdit}>{cardName}</Field> : null}
                {t.account_id ? <Field label={t.type === "transfer" ? "Conta de origem" : "Conta"} onEdit={invested ? undefined : onEdit}>{accountName(t.account_id)}</Field> : null}
                {t.to_account_id ? <Field label="Conta de destino" onEdit={invested ? undefined : onEdit}>{accountName(t.to_account_id)}</Field> : null}
                <Field label="Data" onEdit={invested ? undefined : onEdit}>{longDate(t.date)}</Field>
                {payment ? null : <Field label="Tags" onEdit={onEdit}>{tags}</Field>}
                {payment ? null : <Field label="Observação" onEdit={onEdit}>{t.notes ? <span className="whitespace-pre-line">{t.notes}</span> : null}</Field>}
                {payment || attachments?.items.length ? null : <Field label="Anexos" onEdit={onEdit}>{attachments?.error}</Field>}
              </div>
              {attachments?.items.length ? (
                <section aria-label="Anexos" className="mt-5">
                  <h3 className="mb-2.5 text-[14px] text-ink-muted">Anexos</h3>
                  <AttachmentList items={attachments.items.map(savedItem)} />
                </section>
              ) : null}
            </div>

            <div className="flex shrink-0 items-center gap-2 border-t border-line px-5 py-4 max-sm:pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              {invested ? (
                <Link href="/investimentos" className={buttonClasses("primary", "md", "h-11 flex-1 rounded-xl")}>
                  Ver em Investimentos
                </Link>
              ) : payment ? (
                <Link href={`/cartoes/${t.card_id}?fatura=${t.invoice_month}`} className={buttonClasses("primary", "md", "h-11 flex-1 rounded-xl")}>
                  Ver fatura
                </Link>
              ) : t.card_id ? (
                <span className="flex-1" />
              ) : (
                <Button variant="primary" className="h-11 flex-1 rounded-xl" loading={pending} disabled={loading} onClick={togglePaid}>
                  {t.paid ? `Marcar como não ${paidWord(t)}` : `Marcar como ${paidWord(t)}`}
                </Button>
              )}
              {payment || invested ? null : (
                <Tooltip content="Duplicar">
                  <button type="button" aria-label="Duplicar lançamento" disabled={pending || loading} onClick={duplicate} className={cx(squareButton, "text-ink hover:text-ink-muted")}>
                    <CopyIcon aria-hidden="true" className="size-5" />
                  </button>
                </Tooltip>
              )}
              {invested ? null : (
              <Tooltip content="Excluir">
                <button type="button" aria-label="Excluir lançamento" disabled={pending || loading} onClick={() => setDeleting(true)} className={cx(squareButton, "text-danger hover:bg-danger-soft")}>
                  <TrashIcon aria-hidden="true" className="size-5" />
                </button>
              </Tooltip>
              )}
            </div>
            <DeleteTransactionDialog transaction={deleting ? t : null} onClose={() => setDeleting(false)} onDeleted={onClose} />
          </ArkDialog.Content>
        </ArkDialog.Positioner>
      </Portal>
    </ArkDialog.Root>
  );
}

/** Part of the budget an expense counts in. */
function PlaceName({ place, plan }: { place: BudgetPlace; plan: BudgetPlan }) {
  const part = plan.parts.find((p) => p.id === place);
  if (!part && place !== "free") return "Nenhuma parte";
  return (
    <span className="flex items-center justify-end gap-2">
      <PartMark icon={part?.icon ?? FREE_ICON} color={part?.color} size={24} />
      {part?.name ?? FREE_NAME}
    </span>
  );
}

/** One line of the details block; with `onEdit` it opens the dialog that changes it. Empty values show "--". */
function Field({ label, children, onEdit }: { label: string; children?: ReactNode; onEdit?: () => void }) {
  const line = "flex min-h-13 w-full items-center gap-3 border-b border-line py-3 text-left last:border-b-0";
  const content = (
    <>
      <span className="shrink-0 text-[14px] text-ink-muted">{label}</span>
      <span className="min-w-0 flex-1 text-right text-[14px] font-medium break-words text-ink">{children || "--"}</span>
    </>
  );
  if (!onEdit) return <div className={line}>{content}</div>;
  return (
    <button type="button" onClick={onEdit} className={cx(line, "group")}>
      {content}
      <ChevronRightIcon aria-hidden="true" className="size-[18px] shrink-0 text-ink-subtle group-hover:text-ink" />
    </button>
  );
}
