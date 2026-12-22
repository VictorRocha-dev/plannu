"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { pageClasses } from "@/components/layout/Page";
import type { IsoDate } from "@/domain/dates";
import type { BudgetView as BudgetData, UsualIncome } from "@/server/api/budget";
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
  const [returning, setReturning] = useState(false);
  const exists = budget !== null;
  const [existed, setExisted] = useState(exists);
  if (exists !== existed) {
    setExisted(exists);
    // Deleted: start over.
    if (!exists) setWizard("create");
  }

  if (wizard || !budget) {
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
  return (
    <div className={pageClasses}>
      <div className="flex flex-col gap-5">
        <BudgetSummary budget={budget} today={today} onEdit={() => setWizard("edit")} focusTitle={returning} />
        <PartsCard budget={budget} today={today} />
      </div>
    </div>
  );
}
