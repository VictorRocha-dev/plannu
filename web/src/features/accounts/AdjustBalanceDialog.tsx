"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { DateField } from "@/components/ui/DateField";
import { Dialog } from "@/components/ui/Dialog";
import { TextField } from "@/components/ui/Field";
import { notify } from "@/components/ui/Toaster";
import { todayIso } from "@/domain/dates";
import { formatBRL } from "@/domain/money";
import type { Account } from "@/domain/types";
import { adjustBalanceAction } from "@/server/api/transactions-actions";
import { BalanceField, balanceCents, toBalance } from "./BalanceField";

/** "Ajuste de saldo": type the real balance; the difference becomes one lançamento. */
export function AdjustBalanceDialog({ account, onClose }: { account: Account; onClose: () => void }) {
  const [value, setValue] = useState(() => toBalance(account.balance_cents));
  const [date, setDate] = useState(todayIso());
  const [description, setDescription] = useState("Ajuste de saldo");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const target = balanceCents(value);
  const delta = target - account.balance_cents;

  const save = () =>
    start(async () => {
      const r = await adjustBalanceAction({ account_id: account.id, target_cents: target, date, description });
      if (!r.ok) return setError(r.error);
      notify.success(r.data === 0 ? "O saldo já estava certo." : "Saldo ajustado.");
      onClose();
    });

  return (
    <Dialog writes
      open
      onClose={onClose}
      title={`Ajuste de saldo · ${account.name}`}
      description={`Saldo atual no app: ${formatBRL(account.balance_cents)}. Informe o saldo real da conta.`}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" loading={pending} onClick={save}>
            Ajustar saldo
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <div className="grid grid-cols-2 gap-3">
          <BalanceField label="Saldo real" value={value} onChange={setValue} autoFocus />
          <DateField label="Data" value={date} onChange={setDate} />
        </div>
        <TextField label="Descrição" value={description} onChange={(e) => setDescription(e.target.value)} />
        <p className="rounded-2xl bg-surface-muted px-4 py-3 text-[14px] text-ink-muted">
          {delta === 0 ? "Nenhum ajuste necessário." : <>Será lançado um ajuste de <strong className={delta > 0 ? "text-success" : "text-danger"}>{formatBRL(delta)}</strong>.</>}
        </p>
        {error ? <p role="alert" className="text-[14px] font-medium text-danger">{error}</p> : null}
      </div>
    </Dialog>
  );
}
