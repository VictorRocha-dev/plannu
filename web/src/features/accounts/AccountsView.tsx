"use client";

import { CirclePlusIcon } from "@/components/icons";
import { useState } from "react";
import { ArchivedSection, RegistryPanel, RegistryRow } from "@/components/common/Registry";
import { InstitutionMark } from "@/components/finance/InstitutionMark";
import { Button } from "@/components/ui/Button";
import { formatBRL } from "@/domain/money";
import type { Account } from "@/domain/types";
import { AccountDialog } from "./AccountDialog";

export function AccountsView({ accounts }: { accounts: Account[] }) {
  const [adding, setAdding] = useState(false);
  const active = accounts.filter((a) => !a.archived);
  const archived = accounts.filter((a) => a.archived);
  const row = (a: Account) => (
    <RegistryRow
      key={a.id}
      archived={Boolean(a.archived)}
      href={`/contas/${a.id}`}
      mark={<InstitutionMark institution={a.institution} color={a.color} name={a.name} size={a.archived ? 36 : 44} />}
      name={a.name}
      detail={a.archived || a.include_in_total ? "Conta manual" : "Fora do Saldo Geral"}
      valueLabel="Saldo"
      value={formatBRL(a.balance_cents)}
    />
  );
  return (
    <RegistryPanel
      title="Contas"
      action={
        <Button variant="soft" icon={CirclePlusIcon} onClick={() => setAdding(true)}>
          Nova conta
        </Button>
      }
    >
      {active.length ? <ul>{active.map(row)}</ul> : <p className="mx-auto max-w-sm py-14 text-center text-[15px] text-pretty text-ink-muted">Nenhuma conta ativa. Use o botão Nova conta para adicionar a primeira.</p>}
      {archived.length ? <ArchivedSection title="Contas arquivadas">{archived.map(row)}</ArchivedSection> : null}
      <AccountDialog open={adding} onClose={() => setAdding(false)} />
    </RegistryPanel>
  );
}
