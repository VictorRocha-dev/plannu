"use client";

import { useRef, useState, useTransition } from "react";
import { InstitutionPicker, type MarkValue } from "@/components/finance/InstitutionPicker";
import { accountOption } from "@/components/finance/options";
import { useLookup } from "@/components/finance/RefsContext";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { TextField } from "@/components/ui/Field";
import { InfoTip } from "@/components/ui/InfoTip";
import { MoneyField } from "@/components/ui/MoneyField";
import { Select } from "@/components/ui/Select";
import { notify } from "@/components/ui/Toaster";
import type { Card } from "@/domain/types";
import { saveCardAction } from "@/server/api/accounts-actions";

const DAYS = Array.from({ length: 31 }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }));

/** "Novo cartão manual" / "Editar cartão": icon, limit, closing and due days, payment account. */
export function CardDialog({ open, onClose, card }: { open: boolean; onClose: () => void; card?: Card | null }) {
  return open ? <CardForm onClose={onClose} card={card ?? null} /> : null;
}

function CardForm({ onClose, card }: { onClose: () => void; card: Card | null }) {
  const refs = useLookup();
  const nameRef = useRef<HTMLInputElement>(null);
  const [mark, setMark] = useState<MarkValue>({ institution: card?.institution ?? null, color: card?.color ?? null });
  const [name, setName] = useState(card?.name.trim() ?? "");
  const [limit, setLimit] = useState<number | null>(card?.limit_cents ?? null);
  const [closing, setClosing] = useState(String(card?.closing_day ?? 1));
  const [due, setDue] = useState(String(card?.due_day ?? 1));
  const [account, setAccount] = useState(card?.payment_account_id ? `a${card.payment_account_id}` : refs.accounts[0] ? `a${refs.accounts[0].id}` : "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const save = () =>
    start(async () => {
      const r = await saveCardAction({ name, ...mark, limit_cents: limit ?? 0, closing_day: Number(closing), due_day: Number(due), payment_account_id: account ? account.slice(1) : null }, card?.id);
      if (!r.ok) return setError(r.error);
      notify.success(card ? "Cartão atualizado." : "Cartão criado.");
      onClose();
    });

  return (
    <Dialog writes
      open
      onClose={onClose}
      title={card ? "Editar cartão" : "Novo cartão manual"}
      description={card ? "Atualize os dados deste cartão" : "Preencha os dados do cartão que você deseja criar"}
      size="sm"
      initialFocus={nameRef}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" loading={pending} disabled={!name.trim()} onClick={save}>
            {card ? "Salvar" : "Criar novo cartão"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <InstitutionPicker kind="card" name={name} value={mark} onChange={setMark} />
        <TextField label="Nome do cartão" required ref={nameRef} value={name} onChange={(e) => setName(e.target.value)} placeholder="Insira um nome para identificar este cartão" />
        <MoneyField label="Limite" value={limit} onChange={setLimit} />
        <div className="grid grid-cols-2 gap-3">
          <Select label="Fecha dia" options={DAYS} value={closing} onChange={setClosing} />
          <Select label="Vence dia" options={DAYS} value={due} onChange={setDue} />
        </div>
        <Select label="Conta de pagamento padrão" labelAside={<InfoTip text="Conta sugerida ao pagar a fatura." className="ml-1" />} options={refs.accounts.map(accountOption)} value={account} onChange={setAccount} />
        {error ? <p role="alert" className="text-[14px] font-medium text-danger">{error}</p> : null}
      </div>
    </Dialog>
  );
}
