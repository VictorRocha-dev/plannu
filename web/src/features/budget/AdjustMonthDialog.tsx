import { useId, useState, useTransition, type FormEvent } from "react";
import { FREE_ICON, FREE_NAME, PartMark } from "@/components/finance/PartMark";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { MoneyField } from "@/components/ui/MoneyField";
import { notify } from "@/components/ui/Toaster";
import { cx } from "@/lib/cx";
import { saveBudgetMonthAction } from "@/server/api/budget-actions";
import type { BudgetView } from "@/server/api/budget";
import { monthText, shortMoney } from "../reserve/status";

/** Total and parts of one month only; the plan stays as it is. */
export function AdjustMonthDialog({ budget, onClose }: { budget: BudgetView; onClose: () => void }) {
  const [total, setTotal] = useState<number | null>(budget.total_cents);
  const [amounts, setAmounts] = useState<Record<string, number | null>>(() => Object.fromEntries(budget.parts.map((p) => [p.id, p.limit_cents])));
  const [pending, start] = useTransition();
  const formId = useId();

  // An empty part counts as zero.
  const free = (total ?? 0) - budget.parts.reduce((sum, p) => sum + (amounts[p.id] ?? 0), 0);
  const problem = !total ? "Informe o valor deste mês." : free < 0 ? `As partes passam ${shortMoney(-free)} do valor do mês. Diminua uma delas para salvar.` : null;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (pending || !total || problem) return;
    start(async () => {
      const r = await saveBudgetMonthAction(budget.month, { total_cents: total, amounts: Object.fromEntries(budget.parts.map((p) => [p.id, amounts[p.id] ?? 0])) });
      if (!r.ok) {
        notify.error(r.error);
        return;
      }
      notify.success("Valores do mês atualizados.");
      onClose();
    });
  };

  return (
    <Dialog writes
      open
      onClose={() => !pending && onClose()}
      title="Ajustar só este mês"
      description={`Estes valores valem só para ${monthText(budget.month)}. Seu plano continua igual.`}
      footer={
        <>
          <Button disabled={pending} onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" form={formId} variant="primary" loading={pending} disabled={Boolean(problem)}>
            Salvar
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} className="flex flex-col gap-4">
        <MoneyField label="Valor deste mês" value={total} onChange={setTotal} />
        <div className="grid gap-4 border-t border-line pt-4 sm:grid-cols-2">
          {budget.parts.map((p) => (
            <div key={p.id} className="flex items-end gap-3">
              <PartMark icon={p.icon} color={p.color} />
              <MoneyField label={p.name} value={amounts[p.id]} onChange={(cents) => setAmounts((now) => ({ ...now, [p.id]: cents }))} className="min-w-0 flex-1" />
            </div>
          ))}
        </div>
        <div className="flex items-center gap-3 rounded-2xl bg-surface-muted px-4 py-3">
          <PartMark icon={FREE_ICON} size={40} />
          <div aria-live="polite" className="num min-w-0 flex-1">
            <p className="flex flex-wrap items-baseline justify-between gap-x-3 text-[15px] leading-6 font-semibold text-ink">
              <span>{FREE_NAME}</span>
              <span>{shortMoney(Math.max(0, free))}</span>
            </p>
            <p className={cx("text-[13.5px] leading-5", problem ? "font-medium text-signal-text" : "text-ink-muted")}>{problem ?? "O que sobra para o resto do mês."}</p>
          </div>
        </div>
      </form>
    </Dialog>
  );
}
