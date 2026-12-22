"use client";

import { useState } from "react";
import { pageClasses } from "@/components/layout/Page";
import type { IsoDate } from "@/domain/dates";
import type { Account } from "@/domain/types";
import type { Reserve, ReserveMonth, ReserveMovement } from "@/server/api/reserve";
import { MovementsCard } from "./MovementsCard";
import { PlanSummary } from "./PlanSummary";
import { ReserveHero } from "./ReserveHero";
import { linkedAccounts } from "./status";
import { TrackingCard } from "./TrackingCard";
import { useReserveMove } from "./useReserveMove";
import { NoPlanYet } from "@/features/billing/NoPlanYet";
import { useWriteAccess, useWriteGuard } from "@/components/ui/WriteAccess";
import { ReserveWizard, type WizardStep } from "./ReserveWizard";
import { YieldCard } from "./YieldCard";

type Props = { reserve: Reserve | null; movements: ReserveMovement[]; /** Last 12 months, oldest first, up to the current one. */ history: ReserveMonth[]; accounts: Account[]; today: IsoDate };
type Wizard = { mode: "create" | "edit"; step?: WizardStep };

const CREATE: Wizard = { mode: "create" };

/** "Reserva de emergência": the wizard creates and edits it; in between, how it is going and where it leads. */
export function ReserveView({ reserve, movements, history, accounts, today }: Props) {
  // Kept apart from `reserve`: the wizard shows its own ending after the reserve exists.
  const [wizard, setWizard] = useState<Wizard | null>(reserve ? null : CREATE);
  const [returning, setReturning] = useState(false);
  const { readOnly } = useWriteAccess();
  const blocked = useWriteGuard();
  const exists = reserve !== null;
  const [existed, setExisted] = useState(exists);
  if (exists !== existed) {
    setExisted(exists);
    // Deleted: start over.
    if (!exists) setWizard(CREATE);
  }

  if (readOnly && !reserve) return <NoPlanYet what="a reserva de emergência" action="Criar reserva" />;
  if (!readOnly && (wizard || !reserve)) {
    const { mode, step } = wizard ?? CREATE;
    const close = () => {
      // A wizard that is already gone does not close the one that took its place.
      setWizard((now) => (now === wizard ? null : now));
      setReturning(true);
    };
    return <ReserveWizard key={mode} reserve={reserve} accounts={accounts} today={today} initialStep={step} onClose={close} />;
  }
  if (!reserve) return null;
  return <ReserveDashboard reserve={reserve} movements={movements} history={history} accounts={accounts} today={today} returning={returning} onEdit={(step) => {
    if (!blocked()) setWizard({ mode: "edit", step });
  }} />;
}

type DashboardProps = Props & { reserve: Reserve; /** Back from the wizard. */ returning: boolean; onEdit: (step?: WizardStep) => void };

function ReserveDashboard({ reserve, movements, history, accounts, today, returning, onEdit }: DashboardProps) {
  const { shown, seen, open, dialog } = useReserveMove(reserve, accounts, today);
  const linked = linkedAccounts(reserve, accounts);
  return (
    <div className={pageClasses}>
      <div className="flex flex-col gap-5">
        <ReserveHero reserve={shown} seen={seen} canMove={linked.length > 0} onMove={open} onEdit={() => onEdit()} onChooseAccounts={() => onEdit("place")} focusTitle={returning} />
        {shown.current_cents >= shown.plan.target_cents ? (
          <YieldCard reserve={shown} history={history} accounts={linked} today={today} onRaise={() => onEdit("target")} onYield={() => onEdit("yield")} />
        ) : (
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
            <PlanSummary reserve={shown} accounts={linked} today={today} onEdit={onEdit} />
            <TrackingCard reserve={shown} history={history} today={today} onPlan={() => onEdit("plan")} />
          </div>
        )}
        <MovementsCard movements={movements} account={linked[0]} hasExtra={reserve.plan.extra_cents > 0} />
      </div>
      {dialog}
    </div>
  );
}
