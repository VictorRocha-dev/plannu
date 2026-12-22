import { useId } from "react";
import { CircleMinusIcon, LandmarkIcon, PiggyBankIcon, TrendingUpIcon } from "@/components/icons";
import { MoneyField } from "@/components/ui/MoneyField";
import { PercentField } from "@/components/ui/PercentField";
import type { IsoDate } from "@/domain/dates";
import { formatBRL } from "@/domain/money";
import type { YieldKind } from "@/domain/reserve";
import { formatPercent } from "@/lib/format";
import { ChoiceCard } from "@/components/wizard/ChoiceCard";
import { annualOf, currentOf, isStepValid, monthYield, targetOf, type StepProps } from "./draft";

/** What is saved today and the rate it yields. */
export function YieldStep({ draft, setup, onChange, today }: StepProps & { today: IsoDate }) {
  const name = useId();
  const { account } = draft;
  const current = currentOf(draft, setup);
  const option = (yieldKind: YieldKind) => ({ name, checked: draft.yieldKind === yieldKind, onSelect: () => onChange({ yieldKind }) });
  return (
    <>
      {draft.place === "new" ? (
        <div>
          <MoneyField
            label="Quanto você já tem guardado lá?"
            value={account.balance}
            onChange={(balance) => onChange({ account: { ...account, balance } })}
            hint="Se ainda não tem nada, deixe em branco."
            className="sm:max-w-xs"
          />
          {current !== (account.balance ?? 0) ? <p className="num mt-2 text-[14px] text-ink-muted">Com o que já está na reserva, são {formatBRL(current)}.</p> : null}
        </div>
      ) : (
        <div className="num rounded-2xl bg-surface-muted px-4 py-3.5">
          <p className="text-[14px] text-ink-muted">Você já tem</p>
          <p className="mt-0.5 text-[24px] leading-8 font-semibold tracking-tight text-ink">{formatBRL(current)}</p>
        </div>
      )}
      <fieldset className="flex min-w-0 flex-col gap-3">
        <legend className="mb-3 text-[15px] font-semibold text-ink">Como esse dinheiro rende?</legend>
        <ChoiceCard {...option("cdi")} icon={TrendingUpIcon} title="% do CDI" description="Caixinhas, cofrinhos e a maioria dos CDBs.">
          <div className="grid grid-cols-2 items-start gap-3">
            <PercentField label="Percentual do CDI" value={draft.share} onChange={(share) => onChange({ share })} maxPercent={500} />
            <PercentField label="CDI ao ano" value={draft.cdiRate} onChange={(cdiRate) => onChange({ cdiRate })} />
          </div>
          <p className="-mt-1 text-[13.5px] leading-5 text-ink-muted">O percentual aparece no app do banco, junto da caixinha.</p>
        </ChoiceCard>
        <ChoiceCard {...option("savings")} icon={PiggyBankIcon} title="Poupança" description="0,5% ao mês mais TR. A TR fica fora da conta." />
        <ChoiceCard {...option("fixed")} icon={LandmarkIcon} title="Taxa fixa" description="Um percentual ao ano que não muda.">
          <PercentField label="Rendimento ao ano" value={draft.fixedRate} onChange={(fixedRate) => onChange({ fixedRate })} className="sm:max-w-xs" />
        </ChoiceCard>
        <ChoiceCard {...option("none")} icon={CircleMinusIcon} title="Não rende" description="Dinheiro em casa ou parado na conta." />
      </fieldset>
      <div aria-live="polite" className="empty:hidden">
        {draft.yieldKind !== "none" && isStepValid("yield", draft, setup, today) ? <Earnings annual={annualOf(draft, setup)} current={current} target={targetOf(draft)} /> : null}
      </div>
    </>
  );
}

function Earnings({ annual, current, target }: { annual: number; current: number; target: number }) {
  const now = monthYield(current, annual);
  const later = current < target ? monthYield(target, annual) : 0;
  return (
    <div className="num rounded-2xl bg-surface-muted px-4 py-3.5">
      <p className="text-[18px] leading-7 font-semibold text-ink">Cerca de {formatPercent(annual)} ao ano</p>
      {now > 0 ? <p className="mt-1 text-[14.5px] leading-relaxed text-ink">O que você já tem rende uns {formatBRL(now)} por mês.</p> : null}
      {later > 0 ? <p className="mt-1 text-[14.5px] leading-relaxed text-ink">Com a reserva completa, serão uns {formatBRL(later)} por mês.</p> : null}
      <p className="mt-1 text-[13.5px] leading-relaxed text-ink-muted">Estimativa antes dos impostos.</p>
    </div>
  );
}
