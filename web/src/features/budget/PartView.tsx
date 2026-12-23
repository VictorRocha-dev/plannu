"use client";

import { useState } from "react";
import { CircleCheckIcon, PlusIcon } from "@/components/icons";
import { useComposer } from "@/components/finance/Composer";
import { MonthNav } from "@/components/common/MonthNav";
import { RegistryPage } from "@/components/common/Registry";
import { FREE_ICON, FREE_NAME, PartMark } from "@/components/finance/PartMark";
import { pageTitleClasses } from "@/components/layout/Page";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import type { BudgetPlace, PartKind, PartStatus } from "@/domain/budget";
import { monthOf, shortDate, type IsoDate } from "@/domain/dates";
import type { Transaction } from "@/domain/types";
import type { BudgetView } from "@/server/api/budget";
import { shortMoney } from "../reserve/status";
import { BulkBar, useSelection } from "../transactions/BulkSelection";
import { groupByDate } from "../transactions/totals";
import { TransactionDrawer } from "../transactions/TransactionDrawer";
import { TransactionRow } from "../transactions/TransactionRow";
import { budgetHref } from "./links";
import { coveredText, PartBar, partText, pendingText, usageText } from "./parts";

type Props = { budget: BudgetView; place: BudgetPlace; rows: Transaction[]; today: IsoDate };

type Look = { icon: string; color?: string; name: string; kind: PartKind; /** Null when there is no limit to follow. */ status: PartStatus | null; emptyTitle?: string; empty: string };

function lookOf({ parts, free }: BudgetView, place: BudgetPlace): Look {
  if (place === null) return { icon: "other", name: "Gastos sem parte", kind: "spending", status: null, emptyTitle: "Tudo organizado", empty: "Todos os gastos deste mês já têm uma parte." };
  const own = parts.find((p) => p.id === place);
  if (!own) return { icon: FREE_ICON, name: FREE_NAME, kind: "spending", status: free, empty: "Os gastos que você colocar em Livre aparecem aqui." };
  return { icon: own.icon, color: own.color, name: own.name, kind: own.kind, status: own, empty: own.kind === "saving" ? "O que você guardar neste mês aparece aqui." : "Os gastos que você colocar nesta parte aparecem aqui." };
}

/** One part in a month: how it is going and the lançamentos behind it. */
export function PartView({ budget, place, rows, today }: Props) {
  const [open, setOpen] = useState<Transaction | null>(null);
  const selection = useSelection();
  const { create } = useComposer();
  const { icon, color, name, kind, status, emptyTitle = "Nada por aqui neste mês", empty } = lookOf(budget, place);
  const placing = place === null;
  const covered = place === "free" ? budget.free.covered_cents : 0;
  // A new lançamento is dated today, so only the current month offers it.
  const canAdd = !placing && budget.month === monthOf(today);
  const committed = status ? pendingText(kind, status) : null;
  return (
    <RegistryPage
      back={{ href: budgetHref(budget.month, today), label: "Orçamento" }}
      action={
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          {canAdd ? (
            <Button variant="primary" icon={PlusIcon} onClick={() => create("expense", { place })}>
              Lançar
            </Button>
          ) : null}
          <MonthNav month={budget.month} />
        </div>
      }
    >
      <div className="flex items-start gap-3.5 sm:gap-4">
        <PartMark icon={icon} color={color} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4">
            <h1 className={pageTitleClasses}>{name}</h1>
            <p className="num text-[18px] leading-7 font-semibold text-ink">{status ? partText(kind, status) : shortMoney(budget.unplaced_cents)}</p>
          </div>
          <p className="num flex flex-wrap gap-x-3 text-[14px] leading-5 text-ink-muted">
            <span>{status ? usageText(kind, status) : rows.length ? "Escolha a parte de cada gasto para ele contar no orçamento." : null}</span>
            {committed ? <span>{committed}</span> : null}
            {covered > 0 ? <span>{coveredText(covered)}</span> : null}
          </p>
          {status ? <PartBar label={name} status={status} color={color} saving={kind === "saving"} className="mt-3" /> : null}
        </div>
      </div>

      <div className="mt-5 border-t border-line pt-1">
        {rows.length ? (
          <div className="flex items-center justify-between gap-3 pt-3 sm:px-[22px]">
            <p className="text-[14px] text-ink-muted">{rows.length === 1 ? "1 lançamento" : `${rows.length} lançamentos`}</p>
            <Button variant={placing && !selection.active ? "primary" : "ghost"} icon={CircleCheckIcon} onClick={selection.toggleMode}>
              {selection.active ? "Cancelar" : "Selecionar"}
            </Button>
          </div>
        ) : null}
        <BulkBar selection={selection} rows={rows} placing={placing} />
        {rows.length ? (
          groupByDate(rows).map(([date, items]) => (
            <section key={date} aria-label={shortDate(date)}>
              <h2 className="flex items-center gap-2 px-2 pt-5 pb-2 text-[14px] text-ink-muted after:h-px after:flex-1 after:bg-line sm:px-[22px]">{shortDate(date)}</h2>
              <ul>
                {items.map((t) => (
                  <TransactionRow key={t.id} transaction={t} today={today} detailed selecting={selection.active} selected={selection.ids.has(t.id)} onPress={() => (selection.active ? selection.toggle(t.id) : setOpen(t))} />
                ))}
              </ul>
            </section>
          ))
        ) : (
          <EmptyState mascot title={emptyTitle} description={empty} />
        )}
      </div>
      {/* A lançamento moved to another part leaves the list, but its drawer stays to show where it went. */}
      <TransactionDrawer transaction={open && (rows.find((t) => t.id === open.id) ?? open)} onClose={() => setOpen(null)} today={today} />
    </RegistryPage>
  );
}
