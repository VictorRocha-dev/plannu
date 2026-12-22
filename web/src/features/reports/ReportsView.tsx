import type { ReactNode } from "react";
import { MonthNav } from "@/components/common/MonthNav";
import { TabNav } from "@/components/common/TabNav";
import { pageClasses, pageTitleClasses } from "@/components/layout/Page";
import { monthLabel } from "@/domain/dates";
import { cx } from "@/lib/cx";
import { reportHref, type ReportQuery, type TabKey } from "./query";

const TABS: { key: TabKey; label: string }[] = [
  { key: "categorias", label: "Categorias" },
  { key: "fluxo", label: "Entradas x Saídas" },
  { key: "compromissos", label: "Compromissos" },
  { key: "comparar", label: "Comparar meses" },
  { key: "contas", label: "Contas" },
  { key: "tags", label: "Tags" },
];

/** Frame of Relatórios: title, month pager and the report tabs. */
export function ReportsView({ query, children }: { query: ReportQuery; children: ReactNode }) {
  return (
    <div className={cx(pageClasses, "[print-color-adjust:exact] print:max-w-none print:p-0")}>
      <section className="min-w-0 rounded-3xl border border-line bg-surface print:rounded-none print:border-0">
        <header className="flex min-h-11 px-5 pt-4 sm:px-8 sm:pt-5 print:px-0 flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <h1 className={pageTitleClasses}>Relatórios</h1>
          {/* Comparar meses has its own two months. */}
          {query.tab === "comparar" ? null : (
            <>
              <MonthNav month={query.month} className="max-sm:-mx-2 print:hidden" />
              <p className="hidden text-[15px] font-semibold text-ink print:block">{monthLabel(query.month)}</p>
            </>
          )}
        </header>
        <div className="border-b border-line print:hidden">
          {/* Contas goes back to the account picker, even from inside an account. */}
          <TabNav label="Tipo de relatório" tabs={TABS.map(({ key, label }) => ({ href: reportHref(query, { tab: key, account: null }), label, active: key === query.tab }))} className="px-5 sm:px-8" />
        </div>
        <div className="px-5 pt-6 pb-10 sm:px-8 sm:pt-8 sm:pb-12 print:px-0 print:pt-5 print:pb-0">{children}</div>
      </section>
    </div>
  );
}
