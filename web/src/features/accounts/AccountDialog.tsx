"use client";

import { useRef, useState, useTransition } from "react";
import { InstitutionPicker, type MarkValue } from "@/components/finance/InstitutionPicker";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { TextField } from "@/components/ui/Field";
import { InfoTip } from "@/components/ui/InfoTip";
import { Select } from "@/components/ui/Select";
import { Switch } from "@/components/ui/Switch";
import { notify } from "@/components/ui/Toaster";
import type { Account } from "@/domain/types";
import { saveAccountAction } from "@/server/api/accounts-actions";
import { BalanceField, balanceCents, type Balance } from "./BalanceField";

const KINDS = [
  { value: "checking", label: "Conta corrente" },
  { value: "savings", label: "Poupança" },
  { value: "investment", label: "Investimentos" },
  { value: "cash", label: "Dinheiro" },
  { value: "other", label: "Outros" },
];

export const OUT_OF_TOTAL_LABEL = "Não somar no Saldo Geral";
export const OUT_OF_TOTAL_HINT = "Use para contas que representem seu dinheiro guardado, como Conta Poupança ou Investimento.";

/** "Nova conta manual" / "Editar conta". */
export function AccountDialog({ open, onClose, account }: { open: boolean; onClose: () => void; account?: Account | null }) {
  return open ? <AccountForm onClose={onClose} account={account ?? null} /> : null;
}

function AccountForm({ onClose, account }: { onClose: () => void; account: Account | null }) {
  const nameRef = useRef<HTMLInputElement>(null);
  const [mark, setMark] = useState<MarkValue>({ institution: account?.institution ?? null, color: account?.color ?? null });
  const [name, setName] = useState(account?.name ?? "");
  const [kind, setKind] = useState(account?.kind ?? "checking");
  const [initial, setInitial] = useState<Balance>({ cents: null, negative: false });
  const [outOfTotal, setOutOfTotal] = useState(account ? !account.include_in_total : false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const save = () =>
    start(async () => {
      const r = await saveAccountAction({ name, ...mark, kind, include_in_total: !outOfTotal, initial_balance_cents: balanceCents(initial) }, account?.id);
      if (!r.ok) return setError(r.error);
      notify.success(account ? "Conta atualizada." : "Conta criada.");
      onClose();
    });

  return (
    <Dialog writes
      open
      onClose={onClose}
      title={account ? "Editar conta" : "Nova conta manual"}
      description={account ? "Atualize os dados desta conta" : "Preencha os dados da conta que você deseja criar"}
      size="sm"
      initialFocus={nameRef}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" loading={pending} disabled={!name.trim()} onClick={save}>
            {account ? "Salvar" : "Criar nova conta"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <InstitutionPicker kind="account" name={name} value={mark} onChange={setMark} />
        <TextField label="Nome da conta" required ref={nameRef} value={name} onChange={(e) => setName(e.target.value)} placeholder="Insira um nome para identificar esta conta" />
        {account ? <Select label="Tipo de conta" options={KINDS} value={kind} onChange={setKind} /> : <BalanceField label="Saldo da conta" value={initial} onChange={setInitial} />}
        <div className="flex items-center gap-1.5">
          <Switch labelSide="end" checked={outOfTotal} onChange={setOutOfTotal} label={OUT_OF_TOTAL_LABEL} />
          <InfoTip text={OUT_OF_TOTAL_HINT} />
        </div>
        {error ? <p role="alert" className="text-[14px] font-medium text-danger">{error}</p> : null}
      </div>
    </Dialog>
  );
}
