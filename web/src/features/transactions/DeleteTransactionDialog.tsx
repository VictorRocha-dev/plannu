"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { notify } from "@/components/ui/Toaster";
import { shortDate } from "@/domain/dates";
import { formatBRL } from "@/domain/money";
import type { Transaction } from "@/domain/types";
import { deleteTransactionAction } from "@/server/api/transactions-actions";
import type { Scope } from "@/server/api/transactions";

const SCOPES: [Scope, string][] = [
  ["one", "Somente este"],
  ["future", "Este e os próximos"],
  ["all", "Todos (incluindo anteriores)"],
];

type Props = { transaction: Transaction | null; onClose: () => void; onDeleted?: () => void };

/** Confirms the removal of one lançamento; in a series, asks how much of it goes. */
export function DeleteTransactionDialog({ transaction, ...props }: Props) {
  return transaction ? <Confirm key={transaction.id} transaction={transaction} {...props} /> : null;
}

function Confirm({ transaction, onClose, onDeleted }: Props & { transaction: Transaction }) {
  const [scope, setScope] = useState<Scope>("one");
  const [pending, start] = useTransition();
  const payment = transaction.type === "invoice_payment";

  const remove = () =>
    start(async () => {
      const r = await deleteTransactionAction(transaction.id, scope);
      if (!r.ok) {
        notify.error(r.error);
        return;
      }
      notify.success(payment ? "Pagamento excluído." : r.data > 1 ? `${r.data} lançamentos excluídos.` : "Lançamento excluído.");
      onClose();
      onDeleted?.();
    });

  return (
    <Dialog writes
      open
      alert
      size="sm"
      onClose={onClose}
      title={payment ? "Excluir pagamento?" : "Excluir lançamento?"}
      description={`${transaction.description}, ${formatBRL(Math.abs(transaction.amount_cents))} em ${shortDate(transaction.date)}.${payment ? " O valor volta a ficar em aberto na fatura." : ""}`}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="danger" loading={pending} onClick={remove}>
            Excluir
          </Button>
        </>
      }
    >
      {transaction.series_id ? (
        <fieldset className="flex flex-col gap-1.5">
          <legend className="mb-2 text-[13px] text-ink-muted">Este lançamento faz parte de uma repetição. O que excluir?</legend>
          {SCOPES.map(([value, label]) => (
            <label key={value} className="flex cursor-pointer items-center gap-3 rounded-xl bg-surface-muted px-3.5 py-2.5 text-[14px] font-medium text-ink">
              <input type="radio" name="delete-scope" checked={scope === value} onChange={() => setScope(value)} className="size-4 accent-[var(--yv-accent)]" />
              {label}
            </label>
          ))}
        </fieldset>
      ) : null}
    </Dialog>
  );
}
