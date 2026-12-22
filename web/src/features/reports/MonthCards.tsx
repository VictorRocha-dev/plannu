"use client";

import { Popover } from "@ark-ui/react/popover";
import { Portal } from "@ark-ui/react/portal";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowRightIcon, CalendarIcon, CheckIcon, ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { addMonths, MONTH_NAMES, MONTH_SHORT, monthLabel, parseYm, ym, type YearMonth } from "@/domain/dates";
import { AVERAGE_MONTHS } from "@/domain/report-insights";
import { cx } from "@/lib/cx";
import { reportHref, type ReportQuery } from "./query";
import { COMPARE_MARKS } from "./series";

const AVERAGE_LABEL = `Média dos ${AVERAGE_MONTHS} meses anteriores`;

/** The two sides of Comparar meses, each one a card that opens a month picker. The right one is measured against the left one. */
export function MonthCards({ query, currentMonth }: { query: ReportQuery; currentMonth: YearMonth }) {
  const router = useRouter();
  const { first, second } = query;
  const go = (patch: Partial<ReportQuery>) => router.push(reportHref(query, patch), { scroll: false });
  return (
    <div className="print:hidden">
      <div className="grid items-center gap-3 sm:grid-cols-[1fr_auto_1fr] sm:gap-4">
        <MonthCard
          label="Primeiro mês"
          placeholder="Selecione o mês"
          mark={COMPARE_MARKS.before}
          value={first}
          taken={second}
          currentMonth={currentMonth}
          onSelect={(value) => go({ first: value })}
          average
        />
        <ArrowRightIcon aria-hidden="true" className="mx-auto size-5 text-ink-subtle max-sm:rotate-90" />
        <MonthCard
          label="Segundo mês"
          placeholder="Selecione outro mês"
          mark={COMPARE_MARKS.now}
          value={second}
          taken={first}
          currentMonth={currentMonth}
          onSelect={(value) => go({ second: value })}
        />
      </div>
      {first || second ? null : (
        <div className="mt-5 flex justify-center">
          <Button variant="soft" onClick={() => go({ first: addMonths(currentMonth, -1), second: currentMonth })}>
            Comparar {MONTH_NAMES[parseYm(addMonths(currentMonth, -1)).month - 1].toLowerCase()} com {MONTH_NAMES[parseYm(currentMonth).month - 1].toLowerCase()}
          </Button>
        </div>
      )}
    </div>
  );
}

type MonthCardProps = {
  /** Says which side it is once there is a month to show. */
  label: string;
  placeholder: string;
  mark: string;
  value: YearMonth | "media" | null;
  /** Value of the other card, which this one cannot repeat. */
  taken: YearMonth | "media" | null;
  currentMonth: YearMonth;
  onSelect: (value: YearMonth | "media") => void;
  /** Offers the average of the months before the other card's. */
  average?: boolean;
};

function MonthCard({ label, placeholder, mark, value, taken, currentMonth, onSelect, average }: MonthCardProps) {
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState(0);
  const selected = value && value !== "media" ? value : null;
  const select = (next: YearMonth | "media") => {
    setOpen(false);
    if (next !== value) onSelect(next);
  };
  const arrow = "grid size-10 place-items-center rounded-xl text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink";
  return (
    <Popover.Root
      open={open}
      onOpenChange={(details) => {
        if (details.open) setYear(parseYm(selected ?? (taken && taken !== "media" ? taken : currentMonth)).year);
        setOpen(details.open);
      }}
      positioning={{ placement: "bottom", gutter: 8 }}
      lazyMount
      unmountOnExit
    >
      <Popover.Trigger
        className={cx(
          "group flex min-h-[84px] w-full items-center gap-4 rounded-2xl border bg-surface px-5 py-4 text-left transition-colors hover:border-line-strong hover:bg-surface-muted",
          value ? "border-line" : "border-dashed border-line-strong",
        )}
      >
        <CalendarIcon aria-hidden="true" className={cx("size-7 shrink-0", value ? "text-accent-text" : "text-ink-subtle")} />
        <span className="min-w-0 flex-1">
          {value ? (
            <>
              <span className="flex items-center gap-2 text-[14px] text-ink-muted">
                <span aria-hidden="true" className={cx("shrink-0", mark)} />
                {label}
              </span>
              <span className="mt-0.5 block text-[18px] leading-6 font-semibold tracking-tight text-ink">{value === "media" ? AVERAGE_LABEL : monthLabel(value)}</span>
            </>
          ) : (
            <span className="text-[17px] font-semibold text-ink">{placeholder}</span>
          )}
        </span>
        <ChevronDownIcon aria-hidden="true" className="size-5 shrink-0 text-ink-muted transition-transform group-data-[state=open]:rotate-180" />
      </Popover.Trigger>
      <Portal>
        <Popover.Positioner>
          <Popover.Content aria-label={placeholder} className="w-[320px] max-w-[calc(100vw-2rem)] rounded-2xl border border-line bg-surface p-3 shadow-popover outline-none">
            <div className="flex items-center justify-between">
              <button type="button" aria-label="Ano anterior" className={arrow} onClick={() => setYear(year - 1)}>
                <ChevronLeftIcon aria-hidden="true" className="size-5" />
              </button>
              <p aria-live="polite" className="num text-[16px] font-semibold text-ink">
                {year}
              </p>
              <button type="button" aria-label="Próximo ano" className={arrow} onClick={() => setYear(year + 1)}>
                <ChevronRightIcon aria-hidden="true" className="size-5" />
              </button>
            </div>
            <div className="mt-2 grid grid-cols-3 gap-1.5">
              {MONTH_SHORT.map((name, i) => {
                const month = ym(year, i + 1);
                const active = month === selected;
                return (
                  <button
                    key={name}
                    type="button"
                    aria-label={monthLabel(month)}
                    aria-pressed={active}
                    disabled={month === taken}
                    onClick={() => select(month)}
                    className={cx(
                      "h-11 rounded-xl text-[15px] font-medium transition-colors disabled:cursor-not-allowed disabled:text-ink-subtle disabled:line-through disabled:opacity-60",
                      active ? "bg-accent text-on-accent" : cx("text-ink enabled:hover:bg-surface-muted", month === currentMonth && "ring-1 ring-line-strong ring-inset"),
                    )}
                  >
                    {name}
                  </button>
                );
              })}
            </div>
            {average ? (
              <button type="button" aria-pressed={value === "media"} onClick={() => select("media")} className="mt-2 flex min-h-11 w-full items-center justify-between gap-2 border-t border-line px-2 pt-2 text-left text-[15px] font-medium text-ink hover:text-accent-text">
                {AVERAGE_LABEL}
                {value === "media" ? <CheckIcon aria-hidden="true" className="size-5 shrink-0 text-accent-text" /> : null}
              </button>
            ) : null}
          </Popover.Content>
        </Popover.Positioner>
      </Portal>
    </Popover.Root>
  );
}
