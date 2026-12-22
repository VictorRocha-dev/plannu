import { useState, useTransition } from "react";
import { accountOption } from "@/components/finance/options";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { MoneyField } from "@/components/ui/MoneyField";
import { Select } from "@/components/ui/Select";
import { notify } from "@/components/ui/Toaster";
import type { Account } from "@/domain/types";
import { postReserveYieldAction } from "@/server/api/reserve-actions";

/** Starts with the estimate; the user can type what the bank shows. */
export function PostYieldDialog({ estimate, accounts, onClose }: { estimate: number; accounts: Account[]; onClose: () => void }) {
  const [amount, setAmount] = useState<number | null>(estimate);
  const [account, setAccount] = useState(`a${accounts[0].id}`);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const post = () =>
    start(async () => {
      setError(null);
      const r = await postReserveYieldAction({ account_id: account.slice(1), amount_cents: amount ?? 0 });
      if (!r.ok) return setError(r.error);
      notify.success("Rendimento lançado.");
      onClose();
    });

  return (
    <Dialog writes
      open
      onClose={onClose}
      size="sm"
      title="Lançar rendimento"
      description="Ajusta o saldo da conta e não conta como receita do mês."
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" loading={pending} disabled={!amount} onClick={post}>
            Lançar
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <MoneyField label="Valor" value={amount} onChange={setAmount} hint="Se o banco mostrar outro valor, use o dele." />
        {accounts.length > 1 ? <Select label="Conta" options={accounts.map((a) => ({ ...accountOption(a), description: undefined }))} value={account} onChange={setAccount} /> : null}
        {error ? (
          <p role="alert" className="text-[14px] font-medium text-danger">
            {error}
          </p>
        ) : null}
      </div>
    </Dialog>
  );
}
