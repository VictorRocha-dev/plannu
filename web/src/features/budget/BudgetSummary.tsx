import { useEffect, useRef, useState, useTransition } from "react";
import { MonthNav } from "@/components/common/MonthNav";
import { PencilIcon, SlidersHorizontalIcon } from "@/components/icons";
import { pageTitleClasses, panelClasses } from "@/components/layout/Page";
import { Button } from "@/components/ui/Button";
import { notify } from "@/components/ui/Toaster";
import { MONTH_NAMES, monthOf, parseYm, type IsoDate } from "@/domain/dates";
import { formatAmount } from "@/domain/money";
import { cx } from "@/lib/cx";
import { saveBudgetMonthAction } from "@/server/api/budget-actions";
import type { BudgetView } from "@/server/api/budget";
import { shortMoney } from "../reserve/status";
import { AdjustMonthDialog } from "./AdjustMonthDialog";
import { committedOf, committedText, partTones, pastTotalText, spentOf } from "./parts";
import { SplitBar } from "./SplitBar";

type Props = {
  budget: BudgetView;
  today: IsoDate;
  onEdit: () => void;
  /** Coming back from the wizard, the focus goes to the title. */
  focusTitle: boolean;
};

/** The "R$" never parts from its value. */
const tight = (cents: number) => shortMoney(cents).replace(" ", "\u00a0");

/** Title, month, what can still be spent in it and how it is split. */
export function BudgetSummary({ budget, today, onEdit, focusTitle }: Props) {
  const [adjusting, setAdjusting] = useState(false);
  const [pending, start] = useTransition();
  const title = useRef<HTMLHeadingElement>(null);
  const adjust = useRef<HTMLButtonElement>(null);
  const { month, available_cents: available, total_cents: total } = budget;
  const committed = committedOf(budget);
  const past = month < monthOf(today);
  const saving = budget.parts.find((p) => p.kind === "saving");
  // A closed month also has values of its own, kept when the plan changed: they are not an adjustment to undo.
  const adjusted = budget.adjusted && !past;

  useEffect(() => {
    if (focusTitle) title.current?.focus();
  }, [focusTitle]);

  const backToPlan = () =>
    start(async () => {
      const r = await saveBudgetMonthAction(month, null);
      if (!r.ok) {
        notify.error(r.error);
        return;
      }
      notify.success("O mês voltou aos valores do plano.");
      // The pressed button is gone by then.
      adjust.current?.focus();
    });

  return (
    <section className={panelClasses}>
      <header className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 md:grid-cols-[1fr_auto_1fr]">
        <h1 ref={title} tabIndex={-1} className={cx(pageTitleClasses, "outline-none")}>
          Orçamento
        </h1>
        <MonthNav month={month} className="justify-center max-md:order-last max-md:col-span-2" />
        <Button variant="ghost" size="sm" icon={PencilIcon} className="-mr-2 h-10 justify-self-end" onClick={onEdit}>
          <span>
            Editar<span className="max-sm:sr-only"> orçamento</span>
          </span>
        </Button>
      </header>

      <div className="mt-4 flex flex-col gap-5 border-t border-line pt-5 md:flex-row md:items-center md:justify-between">
        <div className="min-w-0">
          {available < 0 ? (
            <p className="num text-[18px] leading-7 font-semibold text-balance text-ink">
              {pastTotalText(shortMoney(-available), past ? MONTH_NAMES[parseYm(month).month - 1] : undefined)}
              {past ? null : " Dá para ajustar só este mês."}
            </p>
          ) : (
            <>
              <p className="text-[15px] text-ink-muted">{past ? "Sobrou no orçamento" : "Resta no orçamento"}</p>
              <p className="num text-[34px] leading-11 font-semibold tracking-tight text-ink sm:text-[42px] sm:leading-[52px]">
                <span className="mr-2 text-[18px] font-normal text-ink-muted">R$</span>
                {formatAmount(available)}
              </p>
            </>
          )}
          <p className="num mt-1 text-[15px] leading-6 text-ink-muted">
            {tight(spentOf(budget))} usados de {tight(total)}
            {/* Without it the two values above would not add up to the total. */}
            {saving && saving.limit_cents > 0 ? `, com ${tight(saving.limit_cents)} para guardar` : null}
          </p>
          {committed > 0 ? <p className="num text-[15px] leading-6 text-ink-muted">{committedText(committed, budget.available_after_pending_cents)}</p> : null}
        </div>
        <div className="flex shrink-0 flex-col gap-2 md:items-end">
          {past ? null : (
            <Button ref={adjust} icon={SlidersHorizontalIcon} onClick={() => setAdjusting(true)}>
              Ajustar só este mês
            </Button>
          )}
          {adjusted ? (
            <div className="flex flex-wrap items-center justify-between gap-x-3 text-[13.5px] text-ink-muted">
              <p>Valores só deste mês</p>
              <Button variant="ghost" size="sm" className="-mr-2 h-10" loading={pending} onClick={backToPlan}>
                Voltar ao plano
              </Button>
            </div>
          ) : null}
        </div>
      </div>
      <SplitBar budget={budget} today={today} className="mt-6" />
      {committed > 0 ? <Legend /> : null}
      {adjusting ? <AdjustMonthDialog budget={budget} onClose={() => setAdjusting(false)} /> : null}
    </section>
  );
}

/** What the tones of the bars mean, in the neutral color. */
function Legend() {
  const { fill, committed, track } = partTones(undefined);
  return (
    <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[13.5px] text-ink-muted">
      {[
        { label: "Usado", tone: fill },
        { label: "Comprometido", tone: committed },
        { label: "Livre", tone: track },
      ].map(({ label, tone }) => (
        <li key={label} className="flex items-center gap-2">
          <span aria-hidden="true" className="size-3 rounded-[4px]" style={{ background: tone }} />
          {label}
        </li>
      ))}
    </ul>
  );
}
