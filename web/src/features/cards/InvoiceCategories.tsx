"use client";

import { ChevronDownIcon } from "@/components/icons";
import { useState } from "react";
import { CategoryMark } from "@/components/finance/CategoryMark";
import { useLookup } from "@/components/finance/RefsContext";
import { MONTH_NAMES, parseYm, shortDate, type YearMonth } from "@/domain/dates";
import { formatAmount, formatBRL } from "@/domain/money";
import type { Transaction } from "@/domain/types";
import { cx } from "@/lib/cx";
import { expensesByCategory, type CategorySlice } from "./InvoiceBreakdown";

const percent = new Intl.NumberFormat("pt-BR", { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** "Categorias" view of a bill: total, one color bar and a row per parent category that opens its purchases. */
export function InvoiceCategories({ items, month }: { items: Transaction[]; month: YearMonth }) {
  const { categories } = useLookup();
  const { totalCents, slices } = expensesByCategory(items, categories);
  if (!slices.length) return <p className="py-16 text-center text-[15px] text-ink-muted">Nenhuma despesa nesta fatura.</p>;
  return (
    <div className="mt-5 flex flex-col gap-3.5">
      <section className="rounded-3xl bg-surface-muted px-5 py-[18px]">
        <h2 className="text-[14px] text-ink-muted">Despesas por categoria</h2>
        <p className="num text-[22px] font-bold tracking-tight text-ink">{formatBRL(totalCents)}</p>
        <p className="text-[13px] text-ink-muted">{MONTH_NAMES[parseYm(month).month - 1].toLowerCase()}</p>
        {/* The rows below say the same in text. */}
        <div aria-hidden="true" className="mt-2.5 flex h-[11px] gap-0.5 overflow-hidden rounded-full">
          {slices.map((s) => (
            <span key={s.id ?? "none"} className="min-w-1 rounded-[2px]" style={{ flexGrow: s.totalCents, flexBasis: 0, background: `#${s.color ?? "9ca3af"}` }} />
          ))}
        </div>
      </section>
      <ul className="rounded-3xl bg-surface-muted px-3 py-2 sm:px-5">
        {slices.map((s) => (
          <CategoryLine key={s.id ?? "none"} slice={s} />
        ))}
      </ul>
    </div>
  );
}

function CategoryLine({ slice }: { slice: CategorySlice }) {
  const refs = useLookup();
  const [open, setOpen] = useState(false);
  return (
    <li>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex min-h-[50px] w-full items-center gap-2.5 rounded-xl text-left">
        <CategoryMark color={slice.color} icon={slice.icon} size={40} />
        <span className="min-w-0 flex-1 truncate text-[14.5px] font-medium text-ink">{slice.name}</span>
        <span className="num text-[13px] text-ink-muted">{percent.format(slice.share)}</span>
        <span className="num w-24 text-right text-[14.5px] font-semibold text-ink">{formatBRL(slice.totalCents)}</span>
        <ChevronDownIcon aria-hidden="true" className={cx("ml-0.5 size-3.5 shrink-0 text-ink-muted transition-transform", open && "rotate-180")} />
      </button>
      {open ? (
        <ul className="mb-2 ml-[40px] flex flex-col gap-2 border-l border-line pl-3">
          {slice.items.map((t) => (
            <li key={t.id} className="flex items-center gap-3 pr-6 text-[13.5px]">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-ink">{t.description}</span>
                <span className="block truncate text-[13px] text-ink-muted">
                  {t.category_id !== slice.id && refs.category(t.category_id) ? `${refs.category(t.category_id)!.name} · ` : ""}
                  <span className="num">{shortDate(t.date)}</span>
                </span>
              </span>
              <span className="num text-ink">{formatAmount(t.amount_cents)}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </li>
  );
}
