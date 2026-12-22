"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { WizardFrame } from "@/components/wizard/WizardFrame";
import { playFeedback, primeFeedback } from "@/lib/feedback";
import { saveGuideAccountsAction, saveGuideCardsAction, saveGuideCategoriesAction, saveGuideTagsAction } from "@/server/api/onboarding-actions";
import type { ItemResult, Op } from "@/server/api/onboarding";
import { saveOnboardingAction } from "@/server/api/preferences-actions";
import type { ActionResult } from "@/server/api/action";
import { DoneScreen } from "./DoneScreen";
import { accountOps, applyResults, cardOps, categoryOps, createDraft, failures, GUIDE_STEPS, hasProgress, isStepValid, KIND_OF_STEP, tagOps, totals, type Draft, type Existing, type GuideStep } from "./draft";
import { SKIP_LABEL, STEP_TITLES, yelMoment } from "./script";
import { AccountsStep, CardsStep, CategoriesStep, TagsStep, WelcomeStep } from "./steps";

type Flow = { step: GuideStep; /** Side the next screen comes from: 1 = right, -1 = left. */ direction: 1 | -1; done: boolean };

const neighbor = (step: GuideStep, offset: 1 | -1) => GUIDE_STEPS[GUIDE_STEPS.indexOf(step) + offset];

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Saves where the guide stands. Never throws: a failure here must not hold the person on a screen. */
async function trySaveState(status: "dismissed" | "done"): Promise<boolean> {
  try {
    return (await saveOnboardingAction(status)).ok;
  } catch {
    return false;
  }
}

/** Keeps trying in the background, after the person has already moved on. */
async function retryState(status: "dismissed" | "done") {
  for (const delay of [1500, 4000, 10000]) {
    await wait(delay);
    if (await trySaveState(status)) return;
  }
}

/** One try now; if it fails the person goes on and the rest happens quietly. */
async function settleState(status: "dismissed" | "done") {
  if (!(await trySaveState(status))) void retryState(status);
}

const CONNECTION = "Não foi possível salvar. Confira a conexão e tente de novo.";

const SUBMIT: Record<GuideStep, string> = { welcome: "Vamos começar", accounts: "Continuar", cards: "Continuar", income: "Continuar", expenses: "Continuar", tags: "Concluir" };

/** The guide of the first use: welcome, accounts, cards, categories and tags, one question at a time, with Yel. */
export function OnboardingFlow({ existing }: { existing: Existing }) {
  const router = useRouter();
  const [draft, setDraft] = useState(() => createDraft(existing));
  const [resuming] = useState(() => hasProgress(createDraft(existing)));
  const [flow, setFlow] = useState<Flow>({ step: "welcome", direction: 1, done: false });
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const busy = useRef(false);

  const { step, done } = flow;
  const last = step === "tags";

  const go = (to: Partial<Flow>) => {
    setError(null);
    setFlow((f) => ({ ...f, direction: 1, ...to }));
  };

  /** Runs `work` once at a time; whatever it answers, the button is free again. */
  const run = (work: () => Promise<void>) => {
    if (busy.current) return;
    busy.current = true;
    primeFeedback();
    start(async () => {
      setError(null);
      try {
        await work();
      } catch {
        setError(CONNECTION);
      } finally {
        busy.current = false;
      }
    });
  };

  const finish = async () => {
    await settleState("done");
    playFeedback("created");
    go({ done: true });
  };

  /** Saves one step: what was refused stays on the screen, with its message. */
  async function save<I>(call: (ops: Op<I>[]) => Promise<ActionResult<ItemResult[]>>, ops: Op<I>[], apply: (results: ItemResult[]) => Draft, noun: string) {
    const r = await call(ops);
    if (!r.ok) return setError(r.error);
    setDraft(apply(r.data));
    const failed = failures(r.data);
    if (failed) return setError(`${failed === 1 ? `1 ${noun} não foi salvo` : `${failed} ${noun}s não foram salvos`}. Veja o aviso em cada um e tente de novo.`);
    if (last) await finish();
    else go({ step: neighbor(step, 1) });
  }

  const confirm = () =>
    run(async () => {
      switch (step) {
        case "welcome":
          return go({ step: "accounts" });
        case "accounts":
          return save(saveGuideAccountsAction, accountOps(draft), (r) => ({ ...draft, accounts: applyResults(draft.accounts, r).map((a) => (a.id ? { ...a, funded: true } : a)) }), "conta");
        case "cards":
          return save(saveGuideCardsAction, cardOps(draft), (r) => ({ ...draft, cards: applyResults(draft.cards, r) }), "cartão");
        case "income":
        case "expenses":
          return save(saveGuideCategoriesAction, categoryOps(draft, KIND_OF_STEP[step]), (r) => ({ ...draft, categories: applyResults(draft.categories, r) }), "categoria");
        case "tags":
          return save(saveGuideTagsAction, tagOps(draft), (r) => ({ ...draft, tags: applyResults(draft.tags, r) }), "tag");
      }
    });

  /** Leaves the whole guide for later: the home keeps a line that comes back to it. */
  const leave = () =>
    run(async () => {
      await settleState("dismissed");
      router.push("/");
    });

  const skip = () => (last ? run(finish) : go({ step: neighbor(step, 1) }));

  const back = () => go({ step: neighbor(step, -1), direction: -1 });

  const { scene, line } = yelMoment(step, done);
  const stepProps = { draft, onChange: setDraft };

  return (
    <WizardFrame
      name="Primeiros passos"
      scene={scene}
      standalone
      loop={done ? "success" : undefined}
      line={line}
      progress={{ number: GUIDE_STEPS.indexOf(step) + 1, total: GUIDE_STEPS.length }}
      screen={done ? "done" : step}
      direction={flow.direction}
      focusFirst={false}
      title={done ? "Tudo pronto por aqui" : STEP_TITLES[step]}
      done={done}
      error={error}
      pending={pending}
      valid={done || isStepValid(step, draft)}
      submitLabel={done ? "Ir para o início" : SUBMIT[step]}
      onSubmit={done ? () => router.push("/") : confirm}
      back={done || step === "welcome" ? null : { label: "Voltar", onClick: back }}
      skip={done ? null : { label: SKIP_LABEL, onClick: step === "welcome" ? leave : skip }}
      leave={step === "welcome" ? null : { label: "Sair", onClick: leave }}
    >
      {done ? (
        <DoneScreen counts={totals(draft)} />
      ) : step === "welcome" ? (
        <WelcomeStep resuming={resuming} />
      ) : step === "accounts" ? (
        <AccountsStep {...stepProps} />
      ) : step === "cards" ? (
        <CardsStep {...stepProps} />
      ) : step === "income" || step === "expenses" ? (
        <CategoriesStep {...stepProps} kind={KIND_OF_STEP[step]} />
      ) : (
        <TagsStep {...stepProps} />
      )}
    </WizardFrame>
  );
}
