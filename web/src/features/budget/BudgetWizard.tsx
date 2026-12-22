"use client";

import { useRef, useState, useTransition } from "react";
import { notify } from "@/components/ui/Toaster";
import { WizardFrame } from "@/components/wizard/WizardFrame";
import type { BudgetPlan } from "@/domain/budget";
import { playFeedback, primeFeedback } from "@/lib/feedback";
import { saveBudgetAction } from "@/server/api/budget-actions";
import type { UsualIncome } from "@/server/api/budget";
import { AmountsStep } from "./wizard/AmountsStep";
import { DeleteBudget } from "./wizard/DeleteBudget";
import { DoneScreen } from "./wizard/DoneScreen";
import { buildInput, CREATE_STEPS, createDraft, followUp, isStepValid, type BudgetStep, type Draft } from "./wizard/draft";
import { IntroStep } from "./wizard/IntroStep";
import { PartsStep } from "./wizard/PartsStep";
import { ReviewStep } from "./wizard/ReviewStep";
import { STEP_TITLES, yelMoment } from "./wizard/script";
import { TotalStep } from "./wizard/TotalStep";

type Props = { plan: BudgetPlan | null; /** Null without history. */ usual: UsualIncome | null; /** Opens the editing at the value of the month. */ atTotal?: boolean; onClose: () => void };

type Flow = {
  step: BudgetStep;
  /** Side the next screen comes from: 1 = right, -1 = left. */
  direction: 1 | -1;
  /** Step opened by "Alterar" on the review: the answers "Cancelar" brings back. */
  before: Draft | null;
  done: boolean;
};

const neighbor = (step: BudgetStep, offset: 1 | -1) => CREATE_STEPS[CREATE_STEPS.indexOf(step) + offset];

/** Creates or edits the budget one question at a time, with Yel. */
export function BudgetWizard({ plan, usual, atTotal = false, onClose }: Props) {
  // Creating goes on until the last screen, even after the new budget arrives in the props.
  const [origin] = useState(plan);
  const editing = origin !== null;
  const [draft, setDraft] = useState(() => createDraft(origin));
  const [flow, setFlow] = useState<Flow>({ step: !editing ? "intro" : atTotal ? "total" : "review", direction: 1, before: editing && atTotal ? draft : null, done: false });
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const saving = useRef(false);

  const { step, done, before } = flow;
  const valid = done || isStepValid(step, draft);
  /** While editing, some answers need another one before they can be saved. */
  const next = editing ? followUp(step, draft) : null;
  const saves = step === (editing ? "review" : "amounts");

  const screen = done ? "done" : step;

  const go = (to: Partial<Flow>) => {
    setError(null);
    setFlow({ ...flow, direction: 1, ...to });
  };

  const save = () => {
    if (saving.current) return;
    saving.current = true;
    const fail = (message: string) => {
      saving.current = false;
      setError(message);
    };
    primeFeedback();
    start(async () => {
      setError(null);
      try {
        const r = await saveBudgetAction(buildInput(draft));
        if (!r.ok) return fail(r.error);
      } catch {
        return fail("Não foi possível salvar. Confira a conexão e tente de novo.");
      }
      if (!editing) {
        playFeedback("created");
        return go({ done: true });
      }
      notify.success("Orçamento atualizado.");
      onClose();
    });
  };

  const advance = () => {
    if (saves) return save();
    if (next) return go({ step: next });
    if (!before) return go({ step: neighbor(step, 1) });
    go({ step: "review", before: null });
  };

  const back = () => {
    if (before) {
      setDraft(before);
      go({ step: "review", before: null, direction: -1 });
    } else if (editing) onClose();
    else go({ step: neighbor(step, -1), direction: -1 });
  };

  const submit = () => (done ? onClose() : advance());

  const stepProps = { draft, onChange: setDraft };
  const number = CREATE_STEPS.indexOf(step) + 1;
  const { scene, line } = yelMoment(step, done);
  const submitLabel = done ? "Ver meu orçamento" : saves ? (editing ? "Salvar alterações" : "Criar meu orçamento") : step === "intro" ? "Vamos começar" : "Continuar";

  return (
    <WizardFrame
      name={editing ? "Editar orçamento" : "Orçamento"}
      scene={scene}
      line={line}
      progress={editing ? null : { number, total: CREATE_STEPS.length }}
      screen={screen}
      direction={flow.direction}
      focusFirst={editing}
      title={done ? "Seu orçamento está pronto" : STEP_TITLES[step]}
      done={done}
      error={error}
      pending={pending}
      valid={valid}
      submitLabel={submitLabel}
      onSubmit={submit}
      back={done || step === "intro" ? null : { label: editing ? "Cancelar" : "Voltar", onClick: back }}
    >
      {done ? (
        <DoneScreen />
      ) : step === "intro" ? (
        <IntroStep />
      ) : step === "total" ? (
        <TotalStep {...stepProps} usual={usual} />
      ) : step === "parts" ? (
        <PartsStep {...stepProps} />
      ) : step === "amounts" ? (
        <AmountsStep {...stepProps} />
      ) : (
        <>
          <ReviewStep draft={draft} disabled={pending} onEdit={(target) => go({ step: target, before: draft })} />
          <DeleteBudget disabled={pending} onDeleted={onClose} onError={setError} />
        </>
      )}
    </WizardFrame>
  );
}
