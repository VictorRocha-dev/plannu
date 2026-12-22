import { Button } from "@/components/ui/Button";
import { MoneyField } from "@/components/ui/MoneyField";
import type { UsualIncome } from "@/server/api/budget";
import { shortMoney } from "../../reserve/status";
import { setTotal, type StepProps } from "./draft";
import { textMoney } from "./script";

/** The value to organize. Who already has history gets its average as a shortcut. */
export function TotalStep({ draft, usual, onChange }: StepProps & { usual: UsualIncome | null }) {
  const change = (total: number | null) => onChange(setTotal(draft, total));
  return (
    <div>
      <MoneyField label="Valor do mês" value={draft.total} onChange={change} hint="Pode ser seu salário, sua renda toda ou só uma parte dela." />
      {usual ? (
        <div className="num mt-4 border-t border-line pt-3">
          <p className="text-[14px] leading-5 text-ink-muted">
            {usual.months === 1 ? `No último mês entraram ${textMoney(usual.cents)}.` : `Nos últimos ${usual.months} meses entraram em média ${textMoney(usual.cents)} por mês.`}
          </p>
          {draft.total === usual.cents ? null : (
            <Button size="sm" variant="ghost" className="mt-1 -ml-3.5 text-accent-text! max-sm:h-11" onClick={() => change(usual.cents)}>
              Usar {shortMoney(usual.cents)}
            </Button>
          )}
        </div>
      ) : null}
    </div>
  );
}
