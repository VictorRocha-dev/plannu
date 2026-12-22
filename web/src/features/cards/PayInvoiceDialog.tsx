"use client";

import { useState, useTransition } from "react";
import { accountOption } from "@/components/finance/options";
import { useLookup } from "@/components/finance/RefsContext";
import { Button } from "@/components/ui/Button";
import { DateField } from "@/components/ui/DateField";
import { Dialog } from "@/components/ui/Dialog";
import { MoneyField } from "@/components/ui/MoneyField";
import { Select } from "@/components/ui/Select";
import { notify } from "@/components/ui/Toaster";
import { monthLabel, todayIso, type YearMonth } from "@/domain/dates";
import { payInvoiceAction } from "@/server/api/invoices-actions";

/** "Pagar fatura": takes the amount from an account (default: the card's payment account). */
export function PayInvoiceDialog({ open, onClose, cardId, month, owedCents }: { open: boolean; onClose: () => void; cardId: string; month: YearMonth; owedCents: number }) {
  const refs = useLookup();
  const card = refs.card(cardId);
  const [account, setAccount] = useState(card?.payment_account_id ? `a${card.payment_account_id}` : refs.accounts[0] ? `a${refs.accounts[0].id}` : "");
  const [amount, setAmount] = useState<number | null>(Math.max(0, owedCents));
  const [date, setDate] = useState(todayIso());
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!open) return null;

  const save = () =>
    start(async () => {
      if (!account) return setError("Escolha a conta.");
      const r = await payInvoiceAction({ card_id: cardId, month, account_id: account.slice(1), amount_cents: amount ?? 0, date });
      if (!r.ok) return setError(r.error);
      notify.success("Pagamento registrado.");
      onClose();
    });

  return (
    <Dialog writes
      open
      onClose={onClose}
      title="Pagar fatura"
      description={`${card?.name.trim() ?? "Cartão"} · Fatura de ${monthLabel(month)}`}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" loading={pending} onClick={save}>
            Pagar
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Select label="Pagar com a conta" options={refs.accounts.map(accountOption)} value={account} onChange={setAccount} />
        <div className="grid grid-cols-2 gap-3">
          <MoneyField label="Valor pago" value={amount} onChange={setAmount} hint="Pode ser parcial." />
          <DateField label="Data do pagamento" value={date} onChange={setDate} />
        </div>
        {error ? <p role="alert" className="text-[13px] font-semibold text-danger">{error}</p> : null}
      </div>
    </Dialog>
  );
}
