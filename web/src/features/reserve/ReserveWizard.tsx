"use client";

import { useRef, useState, useTransition } from "react";
import { notify } from "@/components/ui/Toaster";
import { WizardFrame } from "@/components/wizard/WizardFrame";
import type { IsoDate } from "@/domain/dates";
import type { Account } from "@/domain/types";
import { playFeedback, primeFeedback } from "@/lib/feedback";
import { saveReserveAction, saveReserveWithAccountAction } from "@/server/api/reserve-actions";
import type { Reserve } from "@/server/api/reserve";
import { DeleteReserve } from "./wizard/DeleteReserve";
import { DoneScreen } from "./wizard/DoneScreen";
import { applyPatch, buildAccount, buildInput, createDraft, createSetup, isStepValid, WIZARD_STEPS, type Draft, type WizardStep } from "./wizard/draft";
import { IntroStep } from "./wizard/IntroStep";
import { PlaceStep } from "./wizard/PlaceStep";
import { PlanStep } from "./wizard/PlanStep";
import { ReviewStep } from "./wizard/ReviewStep";
import { stepTitle, yelMoment } from "./wizard/script";
import { TargetStep } from "./wizard/TargetStep";
import { YieldStep } from "./wizard/YieldStep";

export type { WizardStep } from "./wizard/draft";

type Props = { reserve: Reserve | null; accounts: Account[]; today: IsoDate; initialStep?: WizardStep; onClose: () => void };

type Flow = {
  step: WizardStep;
  /** Side the next screen comes from: 1 = right, -1 = left. */
  direction: 1 | -1;
  /** Step opened by "Alterar" on the review: the answers "Cancelar" brings back. */
  before: Draft | null;
  milestonesOpen: boolean;
  done: boolean;
};

const neighbor = (step: WizardStep, offset: 1 | -1) => WIZARD_STEPS[WIZARD_STEPS.indexOf(step) + offset];

/** Creates or edits the reserve one question at a time, with Yel. */
export function ReserveWizard({ reserve, accounts, today, initialStep, onClose }: Props) {
  // Creating goes on until the last screen, even after the new reserve arrives in the props.
  const [origin] = useState(reserve);
  const editing = origin !== null;
  /** Opened on one question: it saves from there. */
  const [direct] = useState(editing && initialStep !== undefined && initialStep !== "review");
  const [draft, setDraft] = useState(() => createDraft(origin, accounts, today));
  const [flow, setFlow] = useState<Flow>({ step: initialStep ?? (editing ? "review" : "intro"), direction: 1, before: null, milestonesOpen: false, done: false });
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const saving = useRef(false);

  const { step, done, before } = flow;
  const setup = createSetup(origin, accounts);
  const valid = done || isStepValid(step, draft, setup, today);
  /** Out of the full sequence, a new account still needs its balance, which is asked in the next step. */
  const needsBalance = step === "place" && draft.place === "new" && (direct || before !== null);
  const saves = step === "review" || (direct && !needsBalance);

  const screen = done ? "done" : step;

  const go = (next: Partial<Flow>) => {
    setError(null);
    setFlow({ ...flow, direction: 1, milestonesOpen: false, ...next });
  };

  const save = (answers: Draft) => {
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
        const input = buildInput(answers, setup);
        const r = answers.place === "new" ? await saveReserveWithAccountAction(input, buildAccount(answers)) : await saveReserveAction(input);
        if (!r.ok) return fail(r.error);
      } catch {
        return fail("Não foi possível salvar. Confira a conexão e tente de novo.");
      }
      if (!editing) {
        playFeedback("created");
        return go({ done: true });
      }
      notify.success("Reserva atualizada.");
      onClose();
    });
  };

  const advance = (answers: Draft) => {
    if (saves) save(answers);
    else if (needsBalance) go({ step: "yield" });
    else if (before) go({ step: "review", before: null });
    else go({ step: neighbor(step, 1) });
  };

  const skipPlan = () => {
    const answers = applyPatch(draft, { planMode: "monthly", monthly: null, targetMonth: null });
    setDraft(answers);
    advance(answers);
  };

  const back = () => {
    if (before) {
      setDraft(before);
      go({ step: "review", before: null, direction: -1 });
    } else if (editing) onClose();
    else go({ step: neighbor(step, -1), direction: -1 });
  };

  const submit = () => (done ? onClose() : advance(draft));

  const stepProps = { draft, setup, onChange: (patch: Partial<Draft>) => setDraft((d) => applyPatch(d, patch)) };
  const number = WIZARD_STEPS.indexOf(step) + 1;
  const { scene, line } = yelMoment(step, editing, done);
  const submitLabel = done ? "Ver minha reserva" : saves ? (editing ? "Salvar alterações" : "Criar minha reserva") : step === "intro" ? "Vamos começar" : "Continuar";

  return (
    <WizardFrame
      name={editing ? "Editar reserva de emergência" : "Reserva de emergência"}
      scene={scene}
      line={line}
      progress={editing ? null : { number, total: WIZARD_STEPS.length }}
      screen={screen}
      direction={flow.direction}
      focusFirst={editing}
      title={done ? "Sua reserva está pronta" : stepTitle(step, editing)}
      done={done}
      error={error}
      pending={pending}
      valid={valid}
      submitLabel={submitLabel}
      onSubmit={submit}
      back={done || step === "intro" ? null : { label: before || editing ? "Cancelar" : "Voltar", onClick: back }}
    >
      {done ? (
        <DoneScreen draft={draft} setup={setup} />
      ) : step === "intro" ? (
        <IntroStep />
      ) : step === "target" ? (
        <TargetStep {...stepProps} milestonesOpen={flow.milestonesOpen} />
      ) : step === "place" ? (
        <PlaceStep {...stepProps} />
      ) : step === "yield" ? (
        <YieldStep {...stepProps} today={today} />
      ) : step === "plan" ? (
        <PlanStep {...stepProps} today={today} onSkip={skipPlan} />
      ) : (
        <>
          <ReviewStep draft={draft} setup={setup} today={today} disabled={pending} onEdit={(target, milestonesOpen = false) => go({ step: target, before: draft, milestonesOpen })} />
          {editing ? <DeleteReserve disabled={pending} onDeleted={onClose} onError={setError} /> : null}
        </>
      )}
    </WizardFrame>
  );
}
