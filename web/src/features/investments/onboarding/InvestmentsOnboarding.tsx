"use client";

import { useRef, useState, useTransition } from "react";
import { notify } from "@/components/ui/Toaster";
import { WizardFrame } from "@/components/wizard/WizardFrame";
import type { IsoDate } from "@/domain/dates";
import type { AssetClass } from "@/domain/investments";
import type { Account } from "@/domain/types";
import { playFeedback, primeFeedback } from "@/lib/feedback";
import { createInvestmentAccountAction, createInvestmentAction, saveInvestmentAccountsAction } from "@/server/api/investments-actions";
import { entryInput, entryMove, entryTitle } from "../entry";
import { offline } from "../text";
import { ClassesStep } from "./ClassesStep";
import { ClassStep } from "./ClassStep";
import { DoneScreen } from "./DoneScreen";
import {
  activeEntries,
  bankOf,
  buildAccount,
  createDraft,
  createSetup,
  entriesOf,
  isStepValid,
  linkedAfter,
  moneySideOf,
  remainingAfter,
  removeEntry,
  saveEntry,
  stepsOf,
  targetName,
  targetOf,
  type Draft,
  type OnboardingStep,
} from "./draft";
import { IntroStep } from "./IntroStep";
import { PlaceStep } from "./PlaceStep";
import { ReviewStep } from "./ReviewStep";
import { stepTitle, yelMoment } from "./script";

type Props = {
  accounts: Account[];
  reserveIds: string[];
  today: IsoDate;
  /** Accounts already holding investments: set when the steps run again from the menu. */
  investmentIds?: string[];
  /** Leaves the steps; `next` is a page to open after them. */
  onClose: (next?: string) => void;
  /** Leaves the steps for "Importar da B3". */
  onImport?: () => void;
};

type Flow = {
  step: OnboardingStep;
  /** Side the next screen comes from: 1 = right, -1 = left. */
  direction: 1 | -1;
  /** Step opened by "Alterar" on the review: the answers "Cancelar" brings back. */
  before: Draft | null;
  done: boolean;
};

const FAILED = "Não foi possível salvar. Confira a conexão e tente de novo.";
/** Words from the server's answer, safe to show; anything else thrown (network, framework) shows FAILED. */
class SaveProblem extends Error {}

const isKind = (step: OnboardingStep): step is AssetClass => !["intro", "place", "classes", "review"].includes(step);

/** The first visit: where the investments are, every kind the person has, what they have of each, then everything saved at once. */
export function InvestmentsOnboarding({ accounts, reserveIds, today, investmentIds = [], onClose, onImport }: Props) {
  const replay = investmentIds.length > 0;
  // Taken once: the page refreshes underneath while the steps save.
  const [setup] = useState(() => createSetup(accounts, reserveIds, today, investmentIds));
  const [draft, setDraft] = useState(() => createDraft(setup));
  /** Account this run already opened or linked: a retry after a failure must not open another one. */
  const [created, setCreated] = useState<string | null>(null);
  /** Entries already saved by a try that stopped half way: a retry saves only the rest. */
  const [saved, setSaved] = useState<string[]>([]);
  const [flow, setFlow] = useState<Flow>({ step: "intro", direction: 1, before: null, done: false });
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const saving = useRef(false);

  const steps = stepsOf(draft, created);
  const { step, done, before } = flow;
  const valid = done || isStepValid(step, draft, setup, created);
  const entries = activeEntries(draft);
  const bank = bankOf(draft, setup);

  const go = (next: Partial<Flow>) => {
    setError(null);
    setFlow({ ...flow, direction: 1, ...next });
  };

  /** The account the investments go to, opened or linked now when needed. Throws the words to show. */
  const ensureAccount = async (): Promise<string> => {
    const known = targetOf(draft, created);
    if (created !== null) return created;
    if (draft.place === "new") {
      const r = await createInvestmentAccountAction(buildAccount(draft)).catch(offline);
      if (!r.ok) throw new SaveProblem(r.error);
      setCreated(r.data);
      return r.data;
    }
    // An account already holding investments needs nothing; another one joins them, never replaces them.
    const ids = linkedAfter(setup, known!);
    if (ids) {
      const r = await saveInvestmentAccountsAction(ids).catch(offline);
      if (!r.ok) throw new SaveProblem(r.error);
    }
    const id = known!;
    setCreated(id);
    return id;
  };

  const run = (task: () => Promise<void>) => {
    if (saving.current) return;
    saving.current = true;
    primeFeedback();
    start(async () => {
      setError(null);
      try {
        await task();
      } catch (err) {
        setError(err instanceof SaveProblem ? err.message : FAILED);
      } finally {
        saving.current = false;
      }
    });
  };

  const save = () =>
    run(async () => {
      const account = await ensureAccount();
      const side = moneySideOf(draft);
      const stored = [...saved];
      for (const entry of entries) {
        if (stored.includes(entry.key)) continue;
        const r = await createInvestmentAction(entryInput(entry, account), entryMove(entry, side));
        if (!r.ok) throw new SaveProblem(`${entryTitle(entry)}: ${r.error}`);
        stored.push(entry.key);
        setSaved([...stored]);
      }
      playFeedback("created");
      go({ done: true, before: null });
    });

  const later = () =>
    run(async () => {
      await ensureAccount();
      notify.success("Conta pronta. Adicione seus investimentos quando quiser.");
      onClose();
    });

  const advance = () => {
    if (step === "review") return save();
    // From "Alterar" on the review: the kinds may have changed, so their steps come again; any other answer goes back.
    if (before && step !== "classes") return go({ step: "review", before: null });
    go({ step: steps[steps.indexOf(step) + 1], before: null });
  };

  const back = () => {
    if (before) {
      setDraft(before);
      go({ step: "review", before: null, direction: -1 });
    } else go({ step: steps[Math.max(0, steps.indexOf(step) - 1)], direction: -1 });
  };

  const { scene, line } = yelMoment(step, done, draft.watchOnly);
  const kindEntries = isKind(step) ? entriesOf(draft, step) : [];
  const submitLabel = done
    ? draft.watchOnly || !entries.length
      ? "Explorar o mercado"
      : "Ver meus investimentos"
    : step === "intro"
      ? "Vamos começar"
      : step === "review"
        ? entries.length
          ? `Salvar ${entries.length === 1 ? "investimento" : `${entries.length} investimentos`}`
          : "Concluir"
        : isKind(step) && !kindEntries.length
          ? "Pular esta etapa"
          : "Continuar";
  const backAction = done
    ? draft.watchOnly || !entries.length
      ? { label: "Ver minha carteira", onClick: () => onClose() }
      : { label: "Explorar o mercado", onClick: () => onClose("/investimentos/buscar") }
    : step === "intro"
      ? replay
        ? { label: "Sair da apresentação", onClick: () => onClose() }
        : null
      : { label: before ? "Cancelar" : "Voltar", onClick: back };

  return (
    <WizardFrame
      name="Investimentos"
      scene={scene}
      line={line}
      progress={{ number: steps.indexOf(step) + 1, total: steps.length }}
      screen={done ? "done" : step}
      direction={flow.direction}
      focusFirst={false}
      title={done ? (entries.length ? "Seus investimentos estão aqui" : "Tudo pronto") : stepTitle(step)}
      done={done}
      error={error}
      pending={pending}
      valid={valid}
      submitLabel={submitLabel}
      onSubmit={done ? () => onClose(draft.watchOnly || !entries.length ? "/investimentos/buscar" : undefined) : advance}
      back={backAction}
    >
      {done ? (
        <DoneScreen entries={entries} accountName={targetName(draft, setup) || "Sua conta"} onImport={draft.watchOnly ? undefined : onImport} />
      ) : step === "intro" ? (
        <IntroStep />
      ) : step === "place" ? (
        <PlaceStep draft={draft} setup={setup} onChange={(patch) => setDraft((d) => ({ ...d, ...patch }))} />
      ) : step === "classes" ? (
        <ClassesStep draft={draft} onChange={setDraft} onLater={later} />
      ) : step === "review" ? (
        <ReviewStep draft={draft} setup={setup} created={created} saved={saved} disabled={pending} onEdit={(target) => go({ step: target, before: draft })} />
      ) : (
        <ClassStep
          key={step}
          assetClass={step}
          entries={kindEntries}
          bank={bank}
          today={today}
          remaining={remainingAfter(step, steps)}
          onSave={(entry) => setDraft((d) => saveEntry(d, entry))}
          onRemove={(key) => setDraft((d) => removeEntry(d, key))}
        />
      )}
    </WizardFrame>
  );
}
