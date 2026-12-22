"use client";

import { useState, useTransition } from "react";
import { accountOption } from "@/components/finance/options";
import { useRefs } from "@/components/finance/RefsContext";
import { Button } from "@/components/ui/Button";
import { DateField } from "@/components/ui/DateField";
import { Dialog } from "@/components/ui/Dialog";
import { MoneyField } from "@/components/ui/MoneyField";
import { Select } from "@/components/ui/Select";
import { notify } from "@/components/ui/Toaster";
import type { Transaction } from "@/domain/types";
import { updateInvoicePaymentAction } from "@/server/api/transactions-actions";

/** Edits a registered bill payment (account, value and date); the bill it belongs to does not change. */
export function InvoicePaymentDialog({ payment, onClose }: { payment: Transaction | null; onClose: () => void }) {
  return payment ? <PaymentForm key={payment.id} payment={payment} onClose={onClose} /> : null;
}

function PaymentForm({ payment, onClose }: { payment: Transaction; onClose: () => void }) {
  const { accounts } = useRefs();
  const [account, setAccount] = useState(payment.account_id ? `a${payment.account_id}` : "");
  const [amount, setAmount] = useState<number | null>(-payment.amount_cents);
  const [date, setDate] = useState(payment.date);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const save = () =>
    start(async () => {
      if (!account) return setError("Escolha a conta.");
      const r = await updateInvoicePaymentAction(payment.id, { account_id: account.slice(1), amount_cents: amount ?? 0, date });
      if (!r.ok) return setError(r.error);
      notify.success("Pagamento atualizado.");
      onClose();
    });

  return (
    <Dialog writes
      open
      onClose={onClose}
      title="Editar pagamento"
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" loading={pending} onClick={save}>
            Salvar
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Select label="Conta" options={accounts.map(accountOption)} value={account} onChange={setAccount} placeholder="Escolha a conta" />
        <div className="grid grid-cols-2 gap-3">
          <MoneyField label="Valor pago" value={amount} onChange={setAmount} hint="Pode ser parcial." />
          <DateField label="Data do pagamento" value={date} onChange={setDate} />
        </div>
        {error ? (
          <p role="alert" className="text-[13px] font-semibold text-danger">
            {error}
          </p>
        ) : null}
      </div>
    </Dialog>
  );
}
