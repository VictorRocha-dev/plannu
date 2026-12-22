"use client";

import { Menu } from "@ark-ui/react/menu";
import { Portal } from "@ark-ui/react/portal";
import { CheckIcon, ChevronDownIcon, PrinterIcon } from "@/components/icons";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { IconButton } from "@/components/ui/IconButton";
import { CheckMark } from "@/components/ui/Marks";
import { cx } from "@/lib/cx";
import { reportHref, TAB_PERIODS, type BasisKey, type PeriodKey, type ReportQuery } from "./query";

// Controls shared by the report tabs. Each one changes the URL; the page loads the new report.

const PERIOD_LABELS: Record<PeriodKey, string> = { diario: "Diário", semanal: "Semanal", mensal: "Mensal", acumulado: "Acumulado" };

export function PeriodTabs({ query }: { query: ReportQuery }) {
  return (
    <nav aria-label="Período" className="flex max-w-full overflow-x-auto rounded-xl bg-surface-muted p-1 [scrollbar-width:none] print:hidden">
      {TAB_PERIODS[query.tab].map((period) => {
        const active = period === query.period;
        return (
          <Link
            key={period}
            href={reportHref(query, { period })}
            scroll={false}
            aria-current={active ? "true" : undefined}
            className={cx("flex h-9 items-center rounded-lg px-3.5 text-[14px] font-medium transition-colors max-sm:px-1.5", active ? "bg-indicator text-ink shadow-soft" : "text-ink-muted hover:text-ink")}
          >
            {PERIOD_LABELS[period]}
          </Link>
        );
      })}
    </nav>
  );
}

const BASIS_OPTIONS: { value: BasisKey; label: string; description: string }[] = [
  { value: "fatura", label: "Data da fatura", description: "Exemplo: Apenas as compras da Fatura de Julho serão listados quando seleciono o período de Julho" },
  { value: "compra", label: "Data da compra", description: "Exemplo: Todas compras feitas em Julho serão listadas quando seleciono o período de Julho (independente da fatura que pertencem)" },
  { value: "parcela", label: "Data da parcela", description: "Exemplo: Similar a \"Data da compra\", mas em compras parceladas considera apenas a parcela do mês selecionado" },
];

/** "Gastos de cartão com base na data da compra ▾". */
export function BasisMenu({ query }: { query: ReportQuery }) {
  const router = useRouter();
  const current = BASIS_OPTIONS.find((o) => o.value === query.basis)!;
  return (
    <div className="flex flex-wrap items-center gap-x-1 text-[14px] sm:justify-end text-ink-muted">
      <span id="basis-label">Gastos de cartão com base na</span>
      <Menu.Root positioning={{ placement: "bottom-end", gutter: 6 }} lazyMount unmountOnExit>
        <Menu.Trigger className="group inline-flex items-center gap-1 rounded-lg px-1.5 py-1.5 font-medium text-ink data-[state=open]:bg-surface-muted" aria-label={`Gastos de cartão com base na ${current.label.toLowerCase()}`}>
          {current.label.toLowerCase()}
          <ChevronDownIcon aria-hidden="true" className="size-[18px] text-ink-muted transition-transform group-data-[state=open]:rotate-180 print:hidden" />
        </Menu.Trigger>
        <Portal>
          <Menu.Positioner>
            <Menu.Content className="w-[320px] max-w-[calc(100vw-2rem)] rounded-2xl border border-line bg-surface p-1.5 shadow-popover outline-none">
              <Menu.RadioItemGroup value={query.basis} onValueChange={({ value }) => router.push(reportHref(query, { basis: value as BasisKey }), { scroll: false })} aria-labelledby="basis-label">
                {BASIS_OPTIONS.map((option) => (
                  <Menu.RadioItem key={option.value} value={option.value} className="relative block cursor-pointer rounded-xl py-2.5 pr-9 pl-3 outline-none data-[highlighted]:bg-surface-muted">
                    <Menu.ItemText className="block text-[15px] font-medium text-ink">{option.label}</Menu.ItemText>
                    <span className="mt-0.5 block text-[13px] leading-snug text-ink-muted">{option.description}</span>
                    <Menu.ItemIndicator className="absolute top-3 right-3 text-accent-text">
                      <CheckIcon aria-hidden="true" className="size-5" />
                    </Menu.ItemIndicator>
                  </Menu.RadioItem>
                ))}
              </Menu.RadioItemGroup>
            </Menu.Content>
          </Menu.Positioner>
        </Portal>
      </Menu.Root>
    </div>
  );
}

/** Opens the browser's print dialog, where "Salvar como PDF" is one of the destinations. */
export function PrintButton({ disabled }: { disabled?: boolean }) {
  return <IconButton label="Imprimir ou salvar em PDF" icon={PrinterIcon} disabled={disabled} onClick={() => window.print()} />;
}

/** Checkbox of the report; `href` is the report with it flipped. */
export function QueryToggle({ checked, href, children }: { checked: boolean; href: string; children: ReactNode }) {
  const router = useRouter();
  return (
    <label className="group inline-flex cursor-pointer min-h-10 items-center gap-2.5 text-[14px] font-medium text-ink print:hidden">
      <input type="checkbox" className="peer sr-only" checked={checked} onChange={() => router.push(href, { scroll: false })} />
      <CheckMark checked={checked} className="group-has-focus-visible:outline-2 group-has-focus-visible:outline-offset-2 group-has-focus-visible:outline-focus" />
      {children}
    </label>
  );
}
