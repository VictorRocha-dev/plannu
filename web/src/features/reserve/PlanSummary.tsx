import { Block } from "@/components/common/Card";
import { detailLinkClasses } from "@/components/common/Registry";
import { Button } from "@/components/ui/Button";
import { monthOf, type IsoDate } from "@/domain/dates";
import { annualYield, forecastReserve, type Forecast, type ReservePlan } from "@/domain/reserve";
import type { Account } from "@/domain/types";
import { cx } from "@/lib/cx";
import { formatPercent, plural } from "@/lib/format";
import type { Reserve } from "@/server/api/reserve";
import { PendingYield } from "./PendingYield";
import { monthText, shortMoney } from "./status";

type Props = { reserve: Reserve; /** Linked accounts that can take the yield. */ accounts: Account[]; today: IsoDate; onEdit: (step: "plan" | "yield") => void };

/** How much a month, until when and what it yields, until the reserve is complete. Each line opens its step of the wizard. */
export function PlanSummary({ reserve, accounts, today, onEdit }: Props) {
  const { plan } = reserve;
  const forecast = forecastReserve(plan, reserve.current_cents, today);
  const expired = plan.plan_mode === "date" && plan.target_month !== null && plan.target_month <= monthOf(today);
  const yieldRow = <PlanRow label="Rendimento" {...yieldOf(plan)} action="Alterar o rendimento" onEdit={() => onEdit("yield")} />;

  return (
    <Block title="Seu plano" className="flex flex-col">
      {forecast ? (
        <dl className="-mt-3 flex flex-1 flex-col divide-y divide-line *:flex-1">
          <PlanRow label="Guardar por mês" value={forecast.monthly_cents ? shortMoney(forecast.monthly_cents) : "O rendimento já basta"} action="Alterar quanto guardar por mês" onEdit={() => onEdit("plan")} />
          <PlanRow {...endOf(plan, forecast)} action="Alterar o prazo" onEdit={() => onEdit("plan")} />
          {yieldRow}
        </dl>
      ) : (
        <>
          <Invitation expired={expired} onPlan={() => onEdit("plan")} />
          <dl className="mt-4 border-t border-line">{yieldRow}</dl>
        </>
      )}

      <PendingYield reserve={reserve} accounts={accounts} className="mt-2" />
    </Block>
  );
}

export function PlanRow({ label, value, detail, action, onEdit }: { label: string; value: string; detail?: string; /** Accessible name of "Alterar". */ action: string; onEdit: () => void }) {
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <div className="min-w-0">
        <dt className="text-[13.5px] leading-5 text-ink-muted">{label}</dt>
        <dd className="num text-[15.5px] leading-6 font-semibold text-ink">
          {value}
          {detail ? <span className="block text-[13.5px] leading-5 font-normal text-ink-muted">{detail}</span> : null}
        </dd>
      </div>
      <dd className="shrink-0">
        <button type="button" aria-label={action} onClick={onEdit} className={cx(detailLinkClasses, "-mr-2 h-10 rounded-lg px-2")}>
          Alterar
        </button>
      </dd>
    </div>
  );
}

function Invitation({ expired, onPlan }: { expired: boolean; onPlan: () => void }) {
  return (
    <div className="flex flex-col items-start gap-3">
      <p className="text-[14.5px] leading-relaxed text-ink-muted">{expired ? "Que tal escolher um novo prazo para o seu plano?" : "Escolha quanto guardar por mês e acompanhe sua reserva crescer."}</p>
      <Button variant="soft" onClick={onPlan}>
        {expired ? "Refazer o plano" : "Fazer meu plano"}
      </Button>
    </div>
  );
}

/** A chosen month is the answer; otherwise the number of months is, with the calendar month in small. */
function endOf(plan: ReservePlan, { months, month }: Forecast): { label: string; value: string; detail: string } {
  if (!months || !month) return { label: "Prazo", value: "Ainda sem previsão", detail: "Experimente outro valor por mês." };
  const time = plural(months, "mês", "meses");
  if (plan.plan_mode === "date" && plan.target_month) return { label: "Prazo", value: `Até ${monthText(plan.target_month)}`, detail: `em ${time}` };
  return { label: "Completa em", value: time, detail: `por volta de ${monthText(month)}` };
}

export function yieldOf(plan: ReservePlan): { value: string; detail?: string } {
  const aYear = `${formatPercent(annualYield(plan))} ao ano`;
  switch (plan.yield_kind) {
    case "cdi":
      return { value: `${formatPercent(plan.cdi_share)} do CDI`, detail: `cerca de ${aYear}` };
    case "savings":
      return { value: "Poupança", detail: `cerca de ${aYear}` };
    case "fixed":
      return { value: aYear };
    case "none":
      return { value: "Não rende" };
  }
}
