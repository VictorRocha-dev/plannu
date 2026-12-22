import { Block, Highlight } from "@/components/common/Card";
import { Amount } from "@/components/finance/Amount";
import { CategoryMark } from "@/components/finance/CategoryMark";
import { InstitutionMark } from "@/components/finance/InstitutionMark";
import { PartMark } from "@/components/finance/PartMark";
import { formatBRL } from "@/domain/money";
import { BudgetRing } from "@/features/overview/BudgetRing";
import { PartBar, partText } from "@/features/budget/parts";
import { cx } from "@/lib/cx";
import { HERO } from "../content";
import { BILL, ENTRIES, exampleBudget } from "./hero-data";

// Pieces of the real app, drawn with its own components and invented data, to float beside the headline. They are live HTML at
// their true size: never pictures, so they stay sharp. Decorative, so the whole group is hidden from assistive technology.

const card = "w-[340px] shadow-popover";

/** "Lançamentos": the latest entries of the month. */
export function TransactionsCard({ className }: { className?: string }) {
  return (
    <Block title={HERO.pieces.transactions} compact className={cx(card, className)}>
      <ul className="grid gap-3">
        {ENTRIES.slice(0, 4).map((entry) => (
          <li key={entry.id} className="flex items-center gap-3">
            <CategoryMark color={entry.color} icon={entry.icon} size={38} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14.5px] font-medium text-ink">{entry.name}</span>
              <span className="block truncate text-[13px] text-ink-muted">{entry.sub}</span>
            </span>
            <Amount cents={entry.cents} className="text-[14.5px] font-semibold" />
          </li>
        ))}
      </ul>
    </Block>
  );
}

/** The parts of the budget with what is left in each. */
export function BudgetCard({ className }: { className?: string }) {
  const parts = exampleBudget().parts.slice(0, 3);
  return (
    <Block title={HERO.pieces.budget} compact className={cx(card, className)}>
      <ul className="grid gap-3.5">
        {parts.map((part) => (
          <li key={part.id}>
            <div className="mb-1.5 flex items-center gap-2.5">
              <PartMark icon={part.icon} color={part.color} size={30} />
              <span className="min-w-0 flex-1 truncate text-[14.5px] font-medium text-ink">{part.name}</span>
              <span className="num text-[13.5px] text-ink-muted">{partText(part.kind, part)}</span>
            </div>
            <PartBar label={`${part.name}: ${partText(part.kind, part)}`} status={part} color={part.color} />
          </li>
        ))}
      </ul>
    </Block>
  );
}

/** The bill of a card with what is on it. */
export function BillCard({ className }: { className?: string }) {
  return (
    <Block title={HERO.pieces.bill} compact className={cx(card, className)}>
      <div className="mb-4 flex items-center gap-3">
        <InstitutionMark institution="card" color="101e4c" name={BILL.card} shape="square" size={40} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[14.5px] font-medium text-ink">{BILL.card}</span>
          <span className="block text-[13px] text-ink-muted">{BILL.due}</span>
        </span>
      </div>
      <Highlight label="Fatura atual">{formatBRL(BILL.total)}</Highlight>
      <ul className="mt-4 grid gap-2.5 border-t border-line pt-4">
        {BILL.items.slice(0, 2).map((item) => (
          <li key={item.id} className="flex items-center gap-3">
            <CategoryMark color={item.color} icon={item.icon} size={30} />
            <span className="min-w-0 flex-1 truncate text-[14px] text-ink">
              {item.name} <span className="num text-ink-muted">{item.sub.includes("/") ? item.sub : ""}</span>
            </span>
            <Amount cents={item.cents} tone="plain" className="text-[14px] font-medium" />
          </li>
        ))}
      </ul>
    </Block>
  );
}

/** The ring of the month: how much of the budget is used. */
export function DonutCard({ className }: { className?: string }) {
  const budget = exampleBudget();
  return (
    <Block compact className={cx("w-[300px] shadow-popover", className)}>
      <div className="flex items-center gap-4">
        <BudgetRing budget={budget} size={118} />
        <div className="min-w-0">
          <p className="text-[14px] text-ink-muted">{HERO.pieces.donut}</p>
          <p className="num mt-0.5 text-[22px] leading-7 font-semibold tracking-tight text-ink">{formatBRL(budget.available_cents)}</p>
        </div>
      </div>
    </Block>
  );
}
