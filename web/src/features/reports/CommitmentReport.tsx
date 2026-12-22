import type { ReactNode } from "react";
import { CategoryMark } from "@/components/finance/CategoryMark";
import { MONTH_NAMES, monthShort, parseYm, shortDate } from "@/domain/dates";
import { formatAmount } from "@/domain/money";
import type { Commitments, FixedExpense, InstallmentPlan } from "@/domain/report-insights";
import type { Account, Card, Category } from "@/domain/types";
import { CommitmentChart } from "./CommitmentChart";
import { CommitmentTable } from "./CommitmentTable";
import { PrintButton } from "./controls";
import { EmptyReport, ListArt } from "./EmptyReport";
import { COMMITMENT_FILL, COMMITMENT_MARKS } from "./series";
import { reportTitleClasses } from "./styles";
import { Summary } from "./Summary";

type CommitmentReportProps = { data: Commitments; categories: Category[]; accounts: Account[]; cards: Card[] };

/** What is already committed from the month on: installments and fixed expenses. */
export function CommitmentReport({ data, categories, accounts, cards }: CommitmentReportProps) {
  const { months, plans, fixed } = data;
  const [current] = months;
  const categoryOf = new Map(categories.map((c) => [c.id, c]));
  const originOf = ({ account_id, card_id }: InstallmentPlan | FixedExpense) => (card_id !== null ? cards.find((c) => c.id === card_id) : accounts.find((a) => a.id === account_id))?.name;
  const itemOf = (item: InstallmentPlan | FixedExpense) => ({ description: item.description, origin: originOf(item), category: item.category_id === null ? undefined : categoryOf.get(item.category_id) });

  return (
    <>
      <div className="flex items-start justify-between gap-x-4">
        <div className="min-w-0">
          <h2 className={reportTitleClasses}>Compromissos futuros</h2>
          <p className="mt-1 text-[14px] text-ink-muted">Parcelas e despesas fixas já lançadas. Compras no cartão entram no mês da fatura.</p>
        </div>
        <div className="print:hidden">
          <PrintButton />
        </div>
      </div>
      {plans.length || fixed.length ? (
        <>
          <div className="mt-7 mb-9">
            <Summary
              items={[
                { label: `Comprometido em ${MONTH_NAMES[parseYm(current.month).month - 1]}`, cents: current.total },
                { label: "Parcelas no mês", cents: current.installments, mark: COMMITMENT_MARKS.installments },
                { label: "Fixas no mês", cents: current.fixed, mark: COMMITMENT_MARKS.fixed },
                { label: "Falta pagar em parcelas", cents: plans.reduce((sum, p) => sum + p.owed, 0) },
              ]}
            />
          </div>
          <CommitmentChart months={months} />
          <CommitmentTable months={months} />
          <div className="mt-10 grid gap-x-14 gap-y-10 border-t border-line pt-9 xl:grid-cols-2 print:grid-cols-2 print:gap-x-8">
            <Block title="Quando cada parcela acaba" empty={plans.length ? null : <EmptyReport art={ListArt} title="Nenhuma parcela em aberto" description="As compras parceladas aparecem aqui até a última parcela" />}>
              {plans.map((plan) => (
                <Item key={plan.key} {...itemOf(plan)} cents={plan.owed} note={`termina em ${monthShort(plan.lastMonth)}`}>
                  <PlanProgress plan={plan} />
                </Item>
              ))}
            </Block>
            <Block title="Despesas fixas" empty={fixed.length ? null : <EmptyReport art={ListArt} title="Nenhuma despesa fixa" description="As despesas que se repetem todo mês aparecem aqui" />}>
              {fixed.map((expense) => (
                <Item key={expense.key} {...itemOf(expense)} cents={expense.amount} note={`vencimento ${shortDate(expense.nextDate)}`} />
              ))}
            </Block>
          </div>
        </>
      ) : (
        <div className="pt-14 pb-12">
          <EmptyReport art={ListArt} title="Nenhum compromisso a partir deste mês" description="Lance compras parceladas ou despesas fixas para visualizar seu relatório" />
        </div>
      )}
    </>
  );
}

function Block({ title, empty, children }: { title: string; empty: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={title} className="min-w-0">
      <h3 className="mb-2 text-[17px] font-semibold tracking-tight text-ink">{title}</h3>
      {empty ? <div className="py-10">{empty}</div> : <ul>{children}</ul>}
    </section>
  );
}

function Item({ description, origin, category, cents, note, children }: { description: string; origin?: string; category?: Category; cents: number; note: string; children?: ReactNode }) {
  return (
    <li className="flex min-h-[72px] items-center gap-3.5 border-b border-line px-2 py-3 last:border-b-0 print:break-inside-avoid">
      <CategoryMark color={category?.color} icon={category?.icon} size={44} />
      <div className="min-w-0 flex-1">
        <p className="flex items-baseline justify-between gap-3 text-[15px]">
          <span className="truncate font-medium text-ink" title={description}>
            {description}
          </span>
          <span className="num shrink-0 font-semibold text-ink">{formatAmount(cents)}</span>
        </p>
        <p className="mt-0.5 flex items-baseline justify-between gap-3 text-[14px] text-ink-muted">
          <span className="truncate">{origin}</span>
          <span className="num shrink-0">{note}</span>
        </p>
        {children}
      </div>
    </li>
  );
}

/** The bar is the part already behind. */
function PlanProgress({ plan }: { plan: InstallmentPlan }) {
  const behind = plan.count ? Math.max(0, plan.count - plan.left) / plan.count : 0;
  return (
    <div className="mt-1 flex items-center gap-3 text-[14px] text-ink-muted">
      <span aria-hidden="true" className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-ink/6">
        <span className={`block h-full rounded-full ${COMMITMENT_FILL.installments}`} style={{ width: `${behind * 100}%` }} />
      </span>
      <span className="num shrink-0">
        {plan.left === 1 ? "falta" : "faltam"} {plan.left}
        {plan.count ? ` de ${plan.count}` : null}
      </span>
    </div>
  );
}
