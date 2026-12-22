import { CalendarIcon, PiggyBankIcon, ShieldCheckIcon, TrendingUpIcon, TrophyIcon, type IconType } from "@/components/icons";
import { SummaryList } from "@/components/wizard/SummaryList";
import type { IsoDate } from "@/domain/dates";
import { formatBRL } from "@/domain/money";
import type { YieldKind } from "@/domain/reserve";
import { formatPercent, plural } from "@/lib/format";
import { monthText, shortMoney } from "../status";
import { accountIdsOf, annualOf, currentOf, draftMilestones, extraOf, forecastOf, isComplete, targetOf, type Draft, type Setup, type WizardStep } from "./draft";

type Row = { icon: IconType; label: string; value: string; detail?: string; step: WizardStep; milestones?: boolean };

const YIELD_NAMES: Record<Exclude<YieldKind, "cdi">, string> = { savings: "Poupança", fixed: "Taxa fixa", none: "Não rende" };

function placeText(draft: Draft, setup: Setup) {
  const ids = accountIdsOf(draft, setup);
  const names = setup.choices.filter((a) => ids.includes(a.id)).map((a) => a.name);
  if (draft.place === "new") names.push(draft.account.name.trim());
  if (draft.place === "outside" || extraOf(draft, setup) > 0) names.push("Fora do app");
  return names.join(", ");
}

function planText(draft: Draft, setup: Setup, today: IsoDate): Pick<Row, "value" | "detail"> {
  if (isComplete(draft, setup)) return { value: "Reserva completa", detail: "Não é preciso guardar mais nada." };
  const forecast = forecastOf(draft, setup, today);
  if (!forecast) return { value: "Decidir depois" };
  const monthly = `${shortMoney(forecast.monthly_cents)} por mês`;
  if (draft.planMode === "date" && draft.targetMonth) return { value: `Terminar em ${monthText(draft.targetMonth)}`, detail: monthly };
  return { value: monthly, detail: forecast.months === null ? "Um valor maior completa a reserva." : `Completa em ${plural(forecast.months, "mês", "meses")}` };
}

function summary(draft: Draft, setup: Setup, today: IsoDate): Row[] {
  const steps = draftMilestones(draft, setup);
  const next = steps.find((m) => m.state === "current");
  return [
    { icon: ShieldCheckIcon, label: "Valor", value: formatBRL(targetOf(draft)), step: "target" },
    { icon: PiggyBankIcon, label: "Onde fica", value: placeText(draft, setup), detail: `${formatBRL(currentOf(draft, setup))} hoje`, step: "place" },
    {
      icon: TrendingUpIcon,
      label: "Rendimento",
      value: draft.yieldKind === "cdi" ? `${formatPercent(draft.share ?? 0)} do CDI` : YIELD_NAMES[draft.yieldKind],
      detail: draft.yieldKind === "none" ? undefined : `Cerca de ${formatPercent(annualOf(draft, setup))} ao ano`,
      step: "yield",
    },
    { icon: CalendarIcon, label: "Plano", ...planText(draft, setup, today), step: "plan" },
    { icon: TrophyIcon, label: "Etapas", value: plural(steps.length, "etapa", "etapas"), detail: next ? `A próxima é ${shortMoney(next.cents)}` : "Todas conquistadas", step: "target", milestones: true },
  ];
}

type Props = { draft: Draft; setup: Setup; today: IsoDate; disabled: boolean; onEdit: (step: WizardStep, milestones?: boolean) => void };

/** Everything that was chosen, each row one tap away from being changed. */
export function ReviewStep({ draft, setup, today, disabled, onEdit }: Props) {
  return <SummaryList disabled={disabled} rows={summary(draft, setup, today).map(({ step, milestones, ...row }) => ({ ...row, onEdit: () => onEdit(step, milestones) }))} />;
}
