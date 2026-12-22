"use client";

import { ChevronLeftIcon, ChevronRightIcon } from "@/components/icons";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { addMonths, monthLabel, monthOf, todayIso, type YearMonth } from "@/domain/dates";
import { cx } from "@/lib/cx";

/** "‹ Dezembro 2026 ›": moves the ?mes= of the current page; clicking the label goes back to this month. */
export function MonthNav({ month, param = "mes", className }: { month: YearMonth; param?: string; className?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const go = (m: YearMonth) => {
    const next = new URLSearchParams(params.toString());
    if (m === monthOf(todayIso())) next.delete(param);
    else next.set(param, m);
    const qs = next.toString();
    router.push(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };
  const arrow = "grid size-10 place-items-center rounded-xl text-ink-muted transition-colors hover:bg-ink/5 hover:text-ink";
  return (
    <div className={cx("flex items-center gap-1", className)}>
      <button type="button" aria-label="Mês anterior" className={arrow} onClick={() => go(addMonths(month, -1))}>
        <ChevronLeftIcon aria-hidden="true" className="size-5" />
      </button>
      <button type="button" onClick={() => go(monthOf(todayIso()))} aria-live="polite" className="h-10 min-w-[9.5rem] rounded-xl px-2 text-center text-[16px] font-semibold text-ink transition-colors hover:bg-ink/5" title="Voltar para o mês atual">
        {monthLabel(month)}
      </button>
      <button type="button" aria-label="Próximo mês" className={arrow} onClick={() => go(addMonths(month, 1))}>
        <ChevronRightIcon aria-hidden="true" className="size-5" />
      </button>
    </div>
  );
}
