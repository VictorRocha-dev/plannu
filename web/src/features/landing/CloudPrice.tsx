"use client";

import { useState } from "react";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { formatBRL } from "@/domain/money";
import { PLANS, type PlanId } from "@/features/billing/pricing";

/** What a year paid at once saves, against twelve months. */
export const YEARLY_SAVING = PLANS.monthly.chargeCents * PLANS.yearly.months - PLANS.yearly.chargeCents;

const OPTIONS = [
  { value: "monthly" as const, label: "Mensal" },
  { value: "yearly" as const, label: "Anual" },
];

/** The price of Plannu Cloud, by month or by year. Every value comes from the plans of the subscription screens. */
export function CloudPrice() {
  const [plan, setPlan] = useState<PlanId>("monthly");
  const { chargeCents, months } = PLANS[plan];
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
      <div aria-live="polite">
        <p className="flex items-baseline gap-1.5">
          <span className="num text-[34px] leading-none font-semibold tracking-[-0.035em] text-ink">{formatBRL(Math.round(chargeCents / months))}</span>
          <span className="text-[14.5px] text-ink-muted">por mês</span>
        </p>
        <p className="num mt-1.5 text-[13.5px] text-ink-muted">{plan === "monthly" ? "Cobrado todo mês." : `${formatBRL(chargeCents)} por ano.${YEARLY_SAVING > 0 ? ` Economia de ${formatBRL(YEARLY_SAVING)}.` : ""}`}</p>
      </div>
      <SegmentedControl label="Como pagar" size="sm" options={OPTIONS} value={plan} onChange={setPlan} />
    </div>
  );
}
