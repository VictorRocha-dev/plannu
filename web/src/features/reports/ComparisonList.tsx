"use client";

import { useState } from "react";
import { CategoryMark } from "@/components/finance/CategoryMark";
import { formatAmount } from "@/domain/money";
import type { ReportKind } from "@/domain/reports";
import type { Comparison, ComparisonChild, ComparisonSection } from "@/domain/report-insights";
import { cx } from "@/lib/cx";
import { SECTION_TITLES } from "./Breakdown";
import { COMPARE_FILL, signedAmount } from "./series";

const percent = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 0, signDisplay: "exceptZero" });

function changeText({ change, before }: Comparison) {
  if (change !== null) return percent.format(change);
  return before === 0 ? "novo" : null;
}

/** Spending more is bad, earning more is good. The sign says the same without the color. */
function diffTone(kind: ReportKind, diff: number) {
  if (diff === 0) return "text-ink-subtle";
  return diff > 0 === (kind === "expense") ? "text-danger" : "text-success";
}

/** Despesas and Receitas: the categories that went up beside the ones that went down. */
export function ComparisonList({ sections, beforeName }: { sections: ComparisonSection[]; beforeName: string }) {
  const [openKey, setOpenKey] = useState<string | null>(null);
  return (
    <div className="border-t border-line pt-9">
      {sections.map((section) => {
        const { kind, up, down, same } = section;
        const scale = Math.max(1, ...[...up, ...down].flatMap((c) => [c.now, c.before]));
        const column = (title: string, empty: string, items: Comparison[]) => (
          <div className="min-w-0">
            <h4 className="print:break-after-avoid text-[14px] font-medium text-ink-muted">{title}</h4>
            {items.length ? (
              <ul className="mt-1">
                {items.map((item) => {
                  const key = `${kind}:${item.key}`;
                  return <ComparisonRow key={key} item={item} kind={kind} scale={scale} beforeName={beforeName} open={key === openKey} onToggle={() => setOpenKey((current) => (current === key ? null : key))} />;
                })}
              </ul>
            ) : (
              <p className="mt-3 text-[14px] text-ink-subtle">{empty}</p>
            )}
          </div>
        );
        return (
          <section key={kind} aria-label={SECTION_TITLES[kind]} className="border-b border-line pb-10 last:border-b-0 last:pb-0 not-first:pt-9">
            <h3 className="print:break-after-avoid mb-4 text-[17px] font-semibold tracking-tight text-ink">{SECTION_TITLES[kind]}</h3>
            <div className="grid gap-x-14 gap-y-8 xl:grid-cols-2 print:grid-cols-2 print:gap-x-8">
              {column("Subiram", "Nenhuma categoria subiu.", up)}
              {column("Caíram", "Nenhuma categoria caiu.", down)}
            </div>
            {same.length ? <p className="mt-6 text-[14px] text-ink-muted">Sem mudança: {same.map((c) => c.name).join(", ")}</p> : null}
          </section>
        );
      })}
    </div>
  );
}

type ComparisonRowProps = { item: Comparison; kind: ReportKind; scale: number; beforeName: string; open: boolean; onToggle: () => void };

function ComparisonRow({ item, kind, scale, beforeName, open, onToggle }: ComparisonRowProps) {
  const expandable = item.children.some((c) => !c.isParent);
  const change = changeText(item);
  const classes = "my-1.5 flex min-h-[60px] w-full items-center gap-3.5 rounded-xl px-2 py-2 text-left";
  const content = (
    <>
      <CategoryMark color={item.color} icon={item.icon} size={44} />
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-3 text-[15px]">
          <span className="truncate font-medium text-ink">{item.name}</span>
          <span className="num shrink-0 font-semibold text-ink">{formatAmount(item.now)}</span>
        </span>
        <span className="mt-1 flex items-center gap-3">
          <span aria-hidden="true" className="flex min-w-0 flex-1 flex-col gap-[3px]" title={`${beforeName}: ${formatAmount(item.before)}`}>
            <Bar share={item.now / scale} fill={COMPARE_FILL.now} />
            <Bar share={item.before / scale} fill={COMPARE_FILL.before} />
          </span>
          <span className="sr-only">
            {beforeName}: {formatAmount(item.before)}.
          </span>
          {/* One width for every row, so the bars share a scale. */}
          <span className={cx("num w-[8.5rem] shrink-0 text-right text-[14px] font-medium whitespace-nowrap", diffTone(kind, item.diff))}>
            {signedAmount(item.diff)}
            {change ? ` (${change})` : null}
          </span>
        </span>
      </span>
    </>
  );
  return (
    <li className={cx("border-b border-line last:border-b-0 print:break-inside-avoid", open && "pb-3")}>
      {expandable ? (
        <button type="button" aria-expanded={open} onClick={onToggle} className={cx(classes, "transition-colors", open ? "bg-accent-soft" : "hover:bg-surface-muted")}>
          {content}
        </button>
      ) : (
        <div className={classes}>{content}</div>
      )}
      {open ? (
        <ul>
          {item.children.map((child) => (
            <ChildRow key={child.key} child={child} item={item} kind={kind} />
          ))}
        </ul>
      ) : null}
    </li>
  );
}

function ChildRow({ child, item, kind }: { child: ComparisonChild; item: Comparison; kind: ReportKind }) {
  return (
    <li className="flex min-h-11 items-center gap-3 border-b border-line py-1 pr-2 pl-4 text-[14px] font-medium last:border-b-0">
      <CategoryMark color={item.color} icon={item.icon} size={24} />
      <span className="min-w-0 flex-1 truncate text-ink">
        {child.name}
        {child.isParent ? <span className="font-normal text-ink-subtle"> (categoria pai)</span> : null}
      </span>
      <span className="num shrink-0 text-ink">{formatAmount(child.now)}</span>
      <span className={cx("num w-20 shrink-0 text-right", diffTone(kind, child.diff))}>{signedAmount(child.diff)}</span>
    </li>
  );
}

/** Nothing for zero; tiny amounts still get a visible sliver. */
function Bar({ share, fill }: { share: number; fill: string }) {
  return <span className={cx("block h-1 rounded-full", share > 0 && cx("min-w-[3px]", fill))} style={{ width: `${Math.max(0, share) * 100}%` }} />;
}
