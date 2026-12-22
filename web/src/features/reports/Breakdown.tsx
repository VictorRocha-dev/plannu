"use client";

import { useState } from "react";
import { CategoryMark } from "@/components/finance/CategoryMark";
import { useComposer } from "@/components/finance/Composer";
import { useLookup } from "@/components/finance/RefsContext";
import { shortDate } from "@/domain/dates";
import { formatAmount, formatBRL } from "@/domain/money";
import type { ReportChild, ReportGroup, ReportKind, ReportLine, ReportSection } from "@/domain/reports";
import { cx } from "@/lib/cx";
import { transactionDetailsAction } from "@/server/api/transactions-actions";
import { donutSlice } from "./chartMath";
import { categoryPaint, tagPalette } from "./series";

// Despesas and Receitas as ranked lists next to a donut (Categorias and Tags).

export const SECTION_TITLES: Record<ReportKind, string> = { expense: "Despesas", income: "Receitas" };

const percent = new Intl.NumberFormat("pt-BR", { style: "percent", minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function Breakdown({ sections, mark }: { sections: ReportSection[]; mark: "category" | "tag" }) {
  const [openKey, setOpenKey] = useState<string | null>(null);
  const paint = mark === "tag" ? tagPalette(sections) : categoryPaint;
  return (
    <div>
      {sections
        .filter((s) => s.groups.length > 0)
        .map((section) => {
          const prefix = `${section.kind}:`;
          return (
            <BreakdownSection
              key={section.kind}
              section={section}
              mark={mark}
              paint={paint}
              open={openKey?.startsWith(prefix) ? openKey.slice(prefix.length) : null}
              onToggle={(key) => setOpenKey((current) => (current === prefix + key ? null : prefix + key))}
            />
          );
        })}
    </div>
  );
}

type Paint = (group: ReportGroup) => string;

function BreakdownSection({ section, mark, paint, open, onToggle }: { section: ReportSection; mark: "category" | "tag"; paint: Paint; open: string | null; onToggle: (key: string) => void }) {
  const title = SECTION_TITLES[section.kind];
  return (
    <section aria-label={title} className="border-b border-line pb-10 last:border-b-0 last:pb-0 not-first:pt-9">
      <h3 className="mb-2 text-[17px] font-semibold tracking-tight text-ink">{title}</h3>
      <div className="flex flex-col-reverse gap-8 lg:grid lg:grid-cols-[minmax(0,1fr)_300px] lg:items-start lg:gap-14 print:grid print:grid-cols-[minmax(0,1fr)_220px]">
        <div className="min-w-0">
          <ul>
            {section.groups.map((group) => (
              <GroupRow key={group.key} group={group} mark={mark} color={paint(group)} open={group.key === open} onToggle={() => onToggle(group.key)} />
            ))}
          </ul>
        </div>
        <Donut section={section} paint={paint} active={open} onSelect={onToggle} />
      </div>
    </section>
  );
}

function GroupRow({ group, mark, color, open, onToggle }: { group: ReportGroup; mark: "category" | "tag"; color: string; open: boolean; onToggle: () => void }) {
  const only = group.children.length === 1 && group.children[0].isParent ? group.children[0] : null;
  return (
    <li className={cx("border-b border-line last:border-b-0 print:break-inside-avoid", open && "pb-5")}>
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className={cx("my-1.5 flex min-h-[60px] w-full items-center gap-3.5 rounded-xl px-2 py-2 text-left transition-colors", open ? "bg-accent-soft" : "hover:bg-surface-muted")}
      >
        {mark === "tag" ? (
          <span aria-hidden="true" className="mx-1 size-4 shrink-0 rounded-[5px]" style={{ background: color }} />
        ) : (
          <CategoryMark color={group.color} icon={group.icon} size={44} />
        )}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-medium text-ink">{group.name}</span>
          <span aria-hidden="true" className="mt-2 block h-1.5 overflow-hidden rounded-full bg-ink/6">
            <span className="block h-full rounded-full" style={{ width: `${Math.max(0, group.share) * 100}%`, background: color }} />
          </span>
        </span>
        <span className="num w-[5.5rem] shrink-0 text-right leading-tight sm:w-28">
          <span className="block text-[15px] font-semibold text-ink">{formatAmount(group.total)}</span>
          <span className="mt-1 block text-[14px] text-ink-muted">{percent.format(group.share)}</span>
        </span>
      </button>
      {open ? only ? <RowList rows={only.rows} /> : group.children.map((child) => <ChildRow key={child.key} child={child} group={group} />) : null}
    </li>
  );
}

function ChildRow({ child, group }: { child: ReportChild; group: ReportGroup }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="border-b border-line last:border-b-0">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex min-h-11 w-full items-center gap-3 rounded-xl py-1 pr-2 pl-4 text-left transition-colors hover:bg-surface-muted">
        <CategoryMark color={group.color} icon={group.icon} size={24} />
        <span className="min-w-0 flex-1 truncate text-[14px] font-medium text-ink">
          {child.name}
          {child.isParent ? <span className="font-normal text-ink-subtle"> (categoria pai)</span> : null}
        </span>
        <span className="num shrink-0 text-[14px] font-medium text-ink">{formatAmount(child.total)}</span>
      </button>
      {open ? <RowList rows={child.rows} /> : null}
    </div>
  );
}

/** Lançamentos behind a total; each one opens for editing. */
function RowList({ rows }: { rows: ReportLine[] }) {
  const refs = useLookup();
  const { edit } = useComposer();
  const [opening, setOpening] = useState(false);
  // The report lists only what it shows of a lançamento: the form needs all of it, so it is read when a row is pressed.
  const open = async (id: string) => {
    if (opening) return;
    setOpening(true);
    const found = await transactionDetailsAction(id);
    setOpening(false);
    if (found.ok && found.data) edit(found.data.transaction);
  };
  return (
    <ul className="my-1.5 rounded-2xl bg-surface-muted p-1.5 sm:ml-10 print:bg-transparent">
      {rows.map((row) => (
        <li key={row.id}>
          <button type="button" onClick={() => open(row.id)} className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 py-1.5 text-left text-[14px] transition-colors hover:bg-surface">
            <span className="num w-16 shrink-0 text-ink-muted">{shortDate(row.date)}</span>
            <span className="min-w-0 flex-1 truncate text-ink">
              {row.description}
              {row.installment_total ? <span className="text-ink-muted"> ({row.installment_number}/{row.installment_total})</span> : null}
            </span>
            {row.paid ? null : <span className="shrink-0 text-[13px] text-ink-muted">não pago</span>}
            <span className="hidden max-w-28 truncate text-[14px] text-ink-muted sm:block">{row.card_id ? refs.card(row.card_id)?.name : refs.account(row.account_id)?.name}</span>
            <span className="num shrink-0 text-right font-medium text-ink">{formatAmount(Math.abs(row.amount_cents))}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

const OUTER = 145;
const INNER = 100;

function Donut({ section, paint, active, onSelect }: { section: ReportSection; paint: Paint; active: string | null; onSelect: (key: string) => void }) {
  const visible = section.groups.filter((g) => g.total > 0);
  const total = visible.reduce((sum, g) => sum + g.total, 0);
  const slices = visible.map((group, i) => {
    const before = visible.slice(0, i).reduce((sum, g) => sum + g.total, 0);
    return { group, from: before / total, to: (before + group.total) / total };
  });
  const selected = slices.find((s) => s.group.key === active);
  return (
    // The list carries the same values and the keyboard access; the slices are a pointer shortcut to it.
    <svg viewBox="-157 -157 314 314" role="img" aria-label={`Divisão de ${SECTION_TITLES[section.kind].toLowerCase()}: ${formatBRL(section.total)}`} className="mx-auto w-full max-w-[230px] sm:max-w-[290px]">
      {slices.map(({ group, from, to }) => (
        <path key={group.key} d={donutSlice(OUTER, INNER, from, to)} fill={paint(group)} strokeWidth={slices.length > 1 ? 4 : 0} strokeLinejoin="round" onClick={() => onSelect(group.key)} className="cursor-pointer stroke-surface transition-opacity hover:opacity-90">
          <title>{`${group.name}: ${formatBRL(group.total)} (${percent.format(group.share)})`}</title>
        </path>
      ))}
      <text aria-hidden="true" textAnchor="middle" y={-12} className="fill-ink-muted text-[15px]">
        Total
      </text>
      <text aria-hidden="true" textAnchor="middle" y={18} className="num fill-ink text-[26px] font-semibold tracking-tight">
        {formatAmount(section.total)}
      </text>
      {selected ? <path d={donutSlice(OUTER + 11, OUTER + 2, selected.from, selected.to)} fill={paint(selected.group)} fillOpacity={0.28} /> : null}
    </svg>
  );
}
