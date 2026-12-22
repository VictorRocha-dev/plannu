"use client";

import { ChartColumnIcon, ChevronRightIcon, ListIcon, TrashIcon, type IconType } from "@/components/icons";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useOptimistic, useState, useTransition } from "react";
import { detailBlockClasses, detailLinkClasses, RegistryPage } from "@/components/common/Registry";
import { Amount } from "@/components/finance/Amount";
import { InstitutionMark } from "@/components/finance/InstitutionMark";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { InfoTip } from "@/components/ui/InfoTip";
import { Switch } from "@/components/ui/Switch";
import { notify } from "@/components/ui/Toaster";
import { formatBRL } from "@/domain/money";
import { brDate } from "@/domain/dates";
import type { Account, Transaction } from "@/domain/types";
import { cx } from "@/lib/cx";
import { archiveAccountAction, deleteAccountAction, setAccountInTotalAction } from "@/server/api/accounts-actions";
import { ImportStatementButton } from "@/features/statement-import/ImportStatementButton";
import { TransactionMark } from "@/features/transactions/TransactionBadges";
import { AccountDialog, OUT_OF_TOTAL_HINT, OUT_OF_TOTAL_LABEL } from "./AccountDialog";
import { AdjustBalanceDialog } from "./AdjustBalanceDialog";

export function AccountDetailView({ account, recent }: { account: Account; recent: Transaction[] }) {
  const router = useRouter();
  const [dialog, setDialog] = useState<"edit" | "adjust" | "delete" | null>(null);
  const [pending, start] = useTransition();
  const [outOfTotal, setOutOfTotal] = useOptimistic(!account.include_in_total);
  const close = () => setDialog(null);
  const archived = Boolean(account.archived);

  const toggleTotal = (out: boolean) =>
    start(async () => {
      setOutOfTotal(out);
      const r = await setAccountInTotalAction(account.id, !out);
      if (r.ok) notify.success(out ? "Conta fora do Saldo Geral." : "Conta somada no Saldo Geral.");
      else notify.error(r.error);
    });

  const archive = () =>
    start(async () => {
      const r = await archiveAccountAction(account.id, !archived);
      if (r.ok) notify.success(archived ? "Conta desarquivada." : "Conta arquivada.");
      else notify.error(r.error);
    });

  const remove = () =>
    start(async () => {
      const r = await deleteAccountAction(account.id);
      if (!r.ok) {
        notify.error(r.error);
        close();
        return;
      }
      notify.success("Conta excluída.");
      router.replace("/contas");
    });

  return (
    <RegistryPage back={{ href: "/contas", label: "Contas" }}>
      <div className="space-y-5">
          <section className={detailBlockClasses}>
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
              <div className="flex min-w-0 items-center gap-4">
                <InstitutionMark institution={account.institution} color={account.color} name={account.name} size={52} />
                <div className="min-w-0">
                  <h1 className="truncate text-[22px] leading-8 font-semibold tracking-tight text-ink">{account.name}</h1>
                  <p className="text-[14px] text-ink-muted">{archived ? "Conta manual · Arquivada" : "Conta manual"}</p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {archived ? null : <ImportStatementButton target={{ type: "account", id: account.id }} />}
                <Button onClick={() => setDialog("edit")}>Editar</Button>
                <Button variant={archived ? "secondary" : "dangerOutline"} disabled={pending} onClick={archive}>
                  {archived ? "Desarquivar" : "Arquivar"}
                </Button>
                {archived ? (
                  <Button variant="dangerOutline" disabled={pending} onClick={() => setDialog("delete")}>
                    Excluir
                  </Button>
                ) : null}
              </div>
        </div>
        <div className="mt-6 flex flex-wrap items-end justify-between gap-5 border-t border-line pt-6">
          <div>
            <p className="text-[14px] text-ink-muted">Saldo atual</p>
            <p className="num mt-1 text-[28px] leading-9 font-semibold tracking-tight text-ink">{formatBRL(account.balance_cents)}</p>
            {archived ? null : (
              <button type="button" onClick={() => setDialog("adjust")} className={cx(detailLinkClasses, "mt-2")}>
                Ajustar saldo
              </button>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            <Switch labelSide="end" checked={outOfTotal} onChange={toggleTotal} label={OUT_OF_TOTAL_LABEL} />
            <InfoTip text={OUT_OF_TOTAL_HINT} />
          </div>
        </div>
      </section>

      <div className="grid gap-5 sm:grid-cols-2">
        <DetailLink href={`/lancamentos?origem=a${account.id}`} icon={ListIcon} label="Ver lançamentos" />
        <DetailLink href={`/relatorios?aba=contas&conta=${account.id}`} icon={ChartColumnIcon} label="Relatórios" />
      </div>

        <section className={detailBlockClasses}>
          <div className="mb-3 flex items-center justify-between gap-4">
            <h2 className="text-[18px] font-semibold tracking-tight text-ink">Últimos lançamentos</h2>
            <Link href={`/lancamentos?origem=a${account.id}`} className={detailLinkClasses}>
              Ver todos
            </Link>
          </div>
          {recent.length ? (
            <ul className="divide-y divide-line">
              {recent.map((t) => (
                <li key={t.id} className="flex min-h-16 items-center gap-4 py-2.5">
                  <TransactionMark transaction={t} size={40} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-medium text-ink">{t.description}</span>
                    <span className="num block text-[13.5px] text-ink-muted">{brDate(t.date)}</span>
                  </span>
                  <Amount cents={t.type === "transfer" && t.account_id === account.id ? -Math.abs(t.amount_cents) : t.amount_cents} className="text-[15px] font-semibold" />
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-6 text-[15px] text-ink-muted">Nenhum lançamento nos últimos seis meses.</p>
          )}
        </section>
      </div>

      <AccountDialog open={dialog === "edit"} account={account} onClose={close} />
      {dialog === "adjust" ? <AdjustBalanceDialog account={account} onClose={close} /> : null}
      <Dialog writes
        open={dialog === "delete"}
        alert
        onClose={close}
        size="sm"
        tone="danger"
        icon={TrashIcon}
        title={`Excluir a conta "${account.name}"?`}
        description="Só é possível excluir contas sem lançamentos."
        footer={
          <>
            <Button onClick={close}>Cancelar</Button>
            <Button variant="danger" loading={pending} onClick={remove}>
              Excluir
            </Button>
          </>
        }
      />
    </RegistryPage>
  );
}

function DetailLink({ href, icon: Glyph, label }: { href: string; icon: IconType; label: string }) {
  return (
    <Link href={href} className="group flex items-center gap-4 rounded-3xl border border-line bg-surface p-4 text-[16px] font-semibold text-ink hover:bg-surface-muted sm:px-5">
      <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-accent-soft text-accent-text">
        <Glyph aria-hidden="true" className="size-[22px]" />
      </span>
      <span className="flex-1">{label}</span>
      <ChevronRightIcon aria-hidden="true" className="size-5 text-ink-subtle group-hover:text-ink" />
    </Link>
  );
}
