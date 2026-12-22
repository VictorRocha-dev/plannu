import type { ReportSection } from "@/domain/reports";
import { Breakdown } from "./Breakdown";
import { BasisMenu, PrintButton } from "./controls";
import { EmptyReport, ListArt } from "./EmptyReport";
import type { ReportQuery } from "./query";
import { reportTitleClasses } from "./styles";
import { Summary } from "./Summary";

export function TagReport({ query, sections, sharedTags }: { query: ReportQuery; sections: ReportSection[]; sharedTags: boolean }) {
  const filled = sections.filter((s) => s.groups.length > 0);
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 className={reportTitleClasses}>Tags</h2>
        <div className="flex items-center gap-2">
          {/* Hidden on the plain empty state, but always there to undo a basis that left the report empty. */}
          {filled.length || query.basis !== "compra" ? <BasisMenu query={query} /> : null}
          <div className="print:hidden">
            <PrintButton />
          </div>
        </div>
      </div>
      {filled.length ? (
        <>
          <div className="mt-7 mb-10">
            <Summary items={filled.map((s) => ({ label: s.kind === "expense" ? "Despesas com tags" : "Receitas com tags", cents: s.total }))} />
            {sharedTags ? <p className="mt-3 text-[14px] text-ink-muted">Lançamentos com mais de uma tag contam em cada uma delas.</p> : null}
          </div>
          <Breakdown sections={sections} mark="tag" />
        </>
      ) : (
        <div className="pt-14 pb-12">
          <EmptyReport art={ListArt} title="Nenhum lançamento com tags no período" description="Adicione lançamentos para visualizar seus relatórios" />
        </div>
      )}
    </>
  );
}
