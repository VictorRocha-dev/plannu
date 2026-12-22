"use client";

import { ChartLineIcon, ChartPieIcon, FileDownIcon, ListFilterIcon } from "@/components/icons";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { IconButton } from "@/components/ui/IconButton";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import type { ReportSection } from "@/domain/reports";
import { cx } from "@/lib/cx";
import { Breakdown } from "./Breakdown";
import { BasisMenu, PeriodTabs, PrintButton } from "./controls";
import { downloadCsv, seriesCsv } from "./csv";
import { EmptyReport, ListArt } from "./EmptyReport";
import { FilterDialog } from "./FilterDialog";
import { LinesReport, type LinesData } from "./LinesReport";
import { activeFilters, reportHref, type ReportQuery } from "./query";
import { reportTitleClasses } from "./styles";

type CategoryReportProps = { query: ReportQuery } & ({ sections: ReportSection[]; lines?: undefined } | { lines: LinesData; sections?: undefined });

export function CategoryReport({ query, sections, lines }: CategoryReportProps) {
  const router = useRouter();
  const [filtering, setFiltering] = useState(false);
  const filters = activeFilters(query);
  const empty = lines ? lines.sections.every((s) => !s.lines.length) : sections.every((s) => !s.groups.length);

  return (
    <>
      {/* On phones: title and print, then filters and view, then the periods. */}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 max-sm:gap-x-2">
        <h2 className={cx(reportTitleClasses, "max-sm:grow max-sm:basis-3/4")}>Categorias</h2>
        <div className="flex items-center gap-3 max-sm:order-2 print:hidden">
          <button
            type="button"
            onClick={() => setFiltering(true)}
            className={cx("inline-flex h-11 items-center gap-2 rounded-xl border px-3.5 text-[14px] font-medium transition-colors", filters ? "border-accent bg-accent-soft text-accent-text" : "border-line-strong text-ink hover:bg-surface-muted")}
          >
            <ListFilterIcon aria-hidden="true" className="size-5" />
            Filtros
            {filters ? <span className="num">({filters})</span> : null}
          </button>
          {filters ? (
            <Link href={reportHref(query, { categories: [], origins: [], status: null })} scroll={false} className="text-[14px] font-medium text-ink-muted hover:text-ink hover:underline">
              Limpar
            </Link>
          ) : null}
        </div>
        <div className="ml-auto flex flex-wrap items-center justify-end gap-x-5 gap-y-2 max-sm:contents print:hidden">
          {lines ? (
            <div className="max-sm:order-4 max-sm:w-full">
              <PeriodTabs query={query} />
            </div>
          ) : null}
          <SegmentedControl
            label="Visualização"
            className="max-sm:order-3 max-sm:ml-auto [&>label]:gap-0!"
            value={query.view}
            onChange={(view) => router.push(reportHref(query, { view }), { scroll: false })}
            options={[
              { value: "rosca", label: <ChartPieIcon aria-hidden="true" className="size-5" />, ariaLabel: "Rosca" },
              { value: "linhas", label: <ChartLineIcon aria-hidden="true" className="size-5" />, ariaLabel: "Linhas" },
            ]}
          />
          <div className="flex items-center gap-1 max-sm:order-1 max-sm:-mr-2 print:hidden">
            {/* The periods table is wider than a page: that view exports to CSV instead. */}
            <PrintButton disabled={Boolean(lines)} />
            {lines ? <IconButton label="Exportar CSV" icon={FileDownIcon} disabled={empty} onClick={() => downloadCsv(`relatorio-categorias-${query.month}-${query.period}.csv`, seriesCsv(lines.sections, lines.periods))} /> : null}
          </div>
        </div>
      </div>
      <div className="mt-3 mb-6">
        <BasisMenu query={query} />
      </div>
      {empty ? (
        <div className="py-14">
          <EmptyReport art={ListArt} title="Nenhum lançamento no período" description={filters ? "Mude os filtros ou o período para visualizar seu relatório" : "Adicione lançamentos para visualizar seus relatórios"} />
        </div>
      ) : lines ? (
        <LinesReport {...lines} />
      ) : (
        <Breakdown sections={sections} mark="category" />
      )}
      <FilterDialog query={query} open={filtering} onClose={() => setFiltering(false)} />
    </>
  );
}
