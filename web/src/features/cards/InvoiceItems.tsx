"use client";

import { useWriteGuard } from "@/components/ui/WriteAccess";
import { CopyIcon, EllipsisVerticalIcon, PencilIcon, TrashIcon } from "@/components/icons";
import { useState, useTransition } from "react";
import { Amount } from "@/components/finance/Amount";
import { useComposer } from "@/components/finance/Composer";
import { useLookup } from "@/components/finance/RefsContext";
import { notify } from "@/components/ui/Toaster";
import type { YearMonth } from "@/domain/dates";
import type { Transaction } from "@/domain/types";
import { cx } from "@/lib/cx";
import { duplicateTransactionAction } from "@/server/api/transactions-actions";
import { ActionMenu } from "../transactions/ActionMenu";
import type { Selection } from "../transactions/BulkSelection";
import { DeleteTransactionDialog } from "../transactions/DeleteTransactionDialog";
import { groupByDate } from "../transactions/totals";
import { TransactionBadges, TransactionMark } from "../transactions/TransactionBadges";
import { TransactionDrawer } from "../transactions/TransactionDrawer";
import { invoiceDayLabel } from "./InvoiceBreakdown";

/** Purchases of a bill by day, each with its category line and the ⋮ menu. */
export function InvoiceItems({ items, month, today, selection, emptyText }: { items: Transaction[]; month: YearMonth; today: string; selection: Selection; emptyText: string }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Transaction | null>(null);

  if (!items.length) return <p className="py-16 text-center text-[15px] text-ink-muted">{emptyText}</p>;
  return (
    <>
      {groupByDate(items).map(([date, rows]) => (
        <section key={date} className="pt-4">
          <h3 className="px-1.5 pb-1 text-[13.5px] font-medium text-ink-muted">{invoiceDayLabel(date, month)}</h3>
          <ul>
            {rows.map((t) => (
              <InvoiceItem
                key={t.id}
                transaction={t}
                selecting={selection.active}
                selected={selection.ids.has(t.id)}
                onPress={() => (selection.active ? selection.toggle(t.id) : setOpenId(t.id))}
                onDelete={() => setDeleting(t)}
              />
            ))}
          </ul>
        </section>
      ))}
      <TransactionDrawer transaction={items.find((t) => t.id === openId) ?? null} onClose={() => setOpenId(null)} today={today} />
      <DeleteTransactionDialog transaction={deleting} onClose={() => setDeleting(null)} />
    </>
  );
}

function InvoiceItem({ transaction: t, selecting, selected, onPress, onDelete }: { transaction: Transaction; selecting: boolean; selected: boolean; onPress: () => void; onDelete: () => void }) {
  const refs = useLookup();
  const { edit } = useComposer();
  const [pending, start] = useTransition();
  const blocked = useWriteGuard();
  const duplicate = () => {
    if (blocked()) return;
    start(async () => {
      const r = await duplicateTransactionAction(t.id);
      if (r.ok) notify.success("Lançamento duplicado.");
      else notify.error(r.error);
    });
  };
  return (
    <li className={cx("flex items-center rounded-xl pr-1 transition-colors hover:bg-accent-soft", selected && "bg-accent-soft", pending && "opacity-60")}>
      {selecting ? <input type="checkbox" aria-label={`Selecionar ${t.description}`} checked={selected} onChange={onPress} className="ml-2 size-4 shrink-0 accent-[var(--yv-accent)]" /> : null}
      <button type="button" onClick={onPress} className="flex min-h-[42px] min-w-0 flex-1 items-center gap-3 rounded-xl py-1 pl-2 text-left">
        <TransactionMark transaction={t} size={40} />
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline gap-1.5">
            <span className="truncate text-[15px] leading-tight font-medium text-ink">{t.description}</span>
            {t.installment_total ? (
              <span className="num shrink-0 text-[12.5px] text-ink-muted">
                {t.installment_number}/{t.installment_total}
              </span>
            ) : null}
          </span>
          <span className="flex items-center gap-1.5 text-[13px] leading-snug text-ink-muted">
            <span className="truncate">{refs.category(t.category_id)?.name ?? (t.category_id ? "Categoria arquivada" : "Sem categoria")}</span>
            <TransactionBadges transaction={t} />
          </span>
        </span>
        <Amount cents={t.amount_cents} className={cx("text-[14.5px] font-semibold", t.amount_cents < 0 && "text-ink")} />
      </button>
      <ActionMenu
        trigger={
          <button type="button" aria-label={`Opções de ${t.description}`} disabled={pending} className="ml-1 grid size-10 shrink-0 place-items-center rounded-full text-ink-muted hover:text-ink print:hidden">
            <EllipsisVerticalIcon aria-hidden="true" className="size-5" />
          </button>
        }
        actions={[
          { label: "Editar", icon: PencilIcon, onSelect: () => edit(t) },
          { label: "Duplicar", icon: CopyIcon, onSelect: duplicate },
          { label: "Excluir", icon: TrashIcon, danger: true, onSelect: onDelete },
        ]}
      />
    </li>
  );
}
