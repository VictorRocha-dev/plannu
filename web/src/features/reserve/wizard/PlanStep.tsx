import { useId } from "react";
import { CalendarIcon, HandCoinsIcon } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { MoneyField } from "@/components/ui/MoneyField";
import { Select } from "@/components/ui/Select";
import { addMonths, monthLabel, monthOf, type IsoDate } from "@/domain/dates";
import { formatBRL } from "@/domain/money";
import { plural } from "@/lib/format";
import { monthText, shortMoney } from "../status";
import { ChoiceCard } from "@/components/wizard/ChoiceCard";
import { forecastOf, isComplete, type Draft, type Setup, type StepProps } from "./draft";

const MONTH_CHOICES = 60;

type Props = StepProps & { today: IsoDate; /** "Decidir depois": goes on with no plan. */ onSkip: () => void };

/** How much a month, or until when. The answer follows the typing. */
export function PlanStep({ draft, setup, onChange, today, onSkip }: Props) {
  const name = useId();
  const now = monthOf(today);
  const months = Array.from({ length: MONTH_CHOICES }, (_, i) => addMonths(now, i + 1)).map((value) => ({ value, label: monthLabel(value) }));
  return (
    <>
      <fieldset className="flex min-w-0 flex-col gap-3">
        <legend className="sr-only">Como planejar</legend>
        <ChoiceCard
          name={name}
          icon={HandCoinsIcon}
          title="Guardar um valor por mês"
          description="Você escolhe o valor e vê em quanto tempo completa."
          checked={draft.planMode === "monthly"}
          onSelect={() => onChange({ planMode: "monthly" })}
        >
          <MoneyField label="Guardar por mês" value={draft.monthly} onChange={(monthly) => onChange({ monthly })} />
        </ChoiceCard>
        <ChoiceCard name={name} icon={CalendarIcon} title="Terminar até uma data" description="Você escolhe o mês e vê quanto guardar." checked={draft.planMode === "date"} onSelect={() => onChange({ planMode: "date" })}>
          <Select label="Terminar em" options={months} value={draft.targetMonth ?? ""} onChange={(targetMonth) => onChange({ targetMonth })} search searchPlaceholder="Buscar mês" placeholder="Escolha o mês" />
        </ChoiceCard>
      </fieldset>
      <div aria-live="polite" className="num rounded-2xl bg-surface-muted px-4 py-4 sm:px-5">
        <Answer draft={draft} setup={setup} today={today} />
      </div>
      {isComplete(draft, setup) ? null : (
        <Button variant="ghost" className="-my-2 self-start" onClick={onSkip}>
          Decidir depois
        </Button>
      )}
    </>
  );
}

/** What the plan leads to: how many months it takes, or how much to save a month to finish in the chosen one. */
function Answer({ draft, setup, today }: { draft: Draft; setup: Setup; today: IsoDate }) {
  if (isComplete(draft, setup)) return <p className={leadClasses}>Sua reserva já está completa. Não é preciso guardar mais nada.</p>;
  const forecast = forecastOf(draft, setup, today);
  if (!forecast) return <p className="text-[15px] text-ink-muted">{draft.planMode === "date" ? "Escolha o mês para ver quanto guardar." : "Escolha o valor para ver em quanto tempo você completa."}</p>;
  const { monthly_cents: monthly, months, month, months_without_yield: without } = forecast;
  if (months === null || month === null) return <p className={leadClasses}>Com {shortMoney(monthly)} por mês ainda não dá para completar a reserva. Que tal um valor um pouco maior?</p>;
  if (draft.planMode === "date" && draft.targetMonth && monthly > 0) {
    return (
      <>
        <p className={leadClasses}>Para terminar em {monthText(draft.targetMonth)}, guarde</p>
        <p className={resultClasses}>{formatBRL(monthly)}</p>
        <p className={leadClasses}>por mês</p>
      </>
    );
  }
  return (
    <>
      <p className={leadClasses}>{monthly > 0 ? `Guardando ${shortMoney(monthly)} por mês, você completa em` : "Só com o rendimento, você completa em"}</p>
      <p className={resultClasses}>{plural(months, "mês", "meses")}</p>
      <p className="mt-1 text-[13.5px] leading-5 text-ink-muted">Por volta de {monthText(month)}.</p>
      {monthly > 0 && (without === null || without > months) ? (
        <p className="mt-2 text-[14.5px] leading-relaxed text-ink">{without === null ? "O rendimento te ajuda a chegar lá." : `O rendimento te ajuda e adianta ${plural(without - months, "mês", "meses")}.`}</p>
      ) : null}
    </>
  );
}

const leadClasses = "text-[15px] leading-relaxed text-ink";
const resultClasses = "mt-0.5 text-[30px] leading-10 font-semibold tracking-tight text-accent-text";
