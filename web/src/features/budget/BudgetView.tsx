"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { pageClasses } from "@/components/layout/Page";
import type { IsoDate } from "@/domain/dates";
import type { BudgetView as BudgetData, UsualIncome } from "@/server/api/budget";
import { NoPlanYet } from "@/features/billing/NoPlanYet";
import { useWriteAccess, useWriteGuard } from "@/components/ui/WriteAccess";
import { BudgetSummary } from "./BudgetSummary";
import { BudgetWizard } from "./BudgetWizard";
import { PartsCard } from "./PartsCard";

type Props = { /** Null until it is created. */ budget: BudgetData | null; usual: UsualIncome | null; today: IsoDate; /** Came from "Alterar" in the settings. */ editTotal?: boolean };
type Wizard = "create" | "edit";

/** "Orçamento": the wizard creates and edits it; in between, how the month is going. */
export function BudgetView({ budget, usual, today, editTotal = false }: Props) {
  // Kept apart from `budget`: the wizard shows its own ending after the budget exists.
  const [wizard, setWizard] = useState<Wizard | null>(!budget ? "create" : editTotal ? "edit" : null);
  const router = useRouter();
  const { readOnly } = useWriteAccess();
  const blocked = useWriteGuard();
  const [returning, setReturning] = useState(false);
  const exists = budget !== null;
  const [existed, setExisted] = useState(exists);
  if (exists !== existed) {
    setExisted(exists);
    // Deleted: start over.
    if (!exists) setWizard("create");
  }

  // An inactive plan never opens the wizard: nothing to create, and the edit button explains instead.
  if (readOnly && !budget) return <NoPlanYet what="o orçamento" action="Criar orçamento" />;
  if (!readOnly && (wizard || !budget)) {
    const mode = wizard ?? "create";
    const close = () => {
      // A wizard that is already gone does not close the one that took its place.
      setWizard((now) => (now === wizard ? null : now));
      setReturning(true);
      // So a reload does not open it again.
      if (editTotal) router.replace("/orcamento", { scroll: false });
    };
    return <BudgetWizard key={mode} plan={budget?.plan ?? null} usual={usual} atTotal={editTotal} onClose={close} />;
  }
  if (!budget) return null;
  return (
    <div className={pageClasses}>
      <div className="flex flex-col gap-5">
        <BudgetSummary budget={budget} today={today} onEdit={() => {
            if (!blocked()) setWizard("edit");
          }} focusTitle={returning} />
        <PartsCard budget={budget} today={today} />
      </div>
    </div>
  );
}
