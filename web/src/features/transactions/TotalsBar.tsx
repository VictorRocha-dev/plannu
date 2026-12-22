"use client";

import { MinusIcon, PlusIcon } from "@/components/icons";
import { useState } from "react";
import { formatAmount } from "@/domain/money";
import type { Transaction } from "@/domain/types";
import { cx } from "@/lib/cx";
import { listTotals } from "./totals";

/** Total of the list, stuck to the bottom of the screen; the + opens incomes and expenses. */
export function TotalsBar({ rows, account }: { rows: Transaction[]; account?: number }) {
  const [open, setOpen] = useState(false);
  const { income, expense, transfers, total } = listTotals(rows, account);
  const ToggleIcon = open ? MinusIcon : PlusIcon;
  const line = (label: string, cents: number, color: string) => (
    <div className="flex items-baseline justify-between">
      <dt className="text-ink-muted">{label}</dt>
      <dd className={cx("num font-medium", color)}>{formatAmount(cents)}</dd>
    </div>
  );
  return (
    <footer className="sticky bottom-0 z-10 -mx-3 flex justify-end rounded-b-3xl border-t border-line bg-surface px-5 py-4 sm:-mx-3.5 sm:px-[22px] print:static">
      <dl className="w-full max-w-60 text-[14px]">
        {open ? (
          <div className="mb-2 border-b border-line pb-2.5">
            {line("Total de receitas", income, "text-success")}
            {line("Total de despesas", expense, "text-danger")}
            {transfers ? line("Transferências", transfers, "text-ink") : null}
          </div>
        ) : null}
        <div className="flex items-baseline justify-between">
          <dt className="text-ink-muted">Total</dt>
          <dd className="num text-[20px] font-semibold text-info">{formatAmount(total)}</dd>
        </div>
      </dl>
      <button
        type="button"
        aria-expanded={open}
        aria-label={open ? "Ocultar receitas e despesas" : "Mostrar receitas e despesas"}
        onClick={() => setOpen(!open)}
        className="-mb-0.5 ml-2 grid size-9 shrink-0 place-items-center self-end rounded-full text-ink-muted hover:bg-surface-muted hover:text-ink print:hidden"
      >
        <ToggleIcon aria-hidden="true" className="size-5" />
      </button>
    </footer>
  );
}
