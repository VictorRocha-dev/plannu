import type { NewAccountDraft } from "@/components/finance/NewAccountFields";
import { monthOf, type IsoDate, type YearMonth } from "@/domain/dates";
import { annualYield, DEFAULT_CDI_RATE, forecastReserve, milestonesOf, projectReserve, type YieldKind } from "@/domain/reserve";
import type { Account } from "@/domain/types";
import type { NewReserveAccount, Reserve, ReserveInput } from "@/server/api/reserve";
import type { AccountChoice } from "../AccountChecklist";
import { toInput } from "../status";
import { followTarget, isPastTarget, isSuggestion, rowCents, toRows, type StepRow } from "./milestones";

// What the user has answered so far, and everything the steps read from it. Pure functions.

export type WizardStep = "intro" | "target" | "place" | "yield" | "plan" | "review";
export const WIZARD_STEPS: WizardStep[] = ["intro", "target", "place", "yield", "plan", "review"];

type Place = "new" | "existing" | "outside";

export type AccountDraft = NewAccountDraft & { balance: number | null };

export type Draft = {
  targetMode: "value" | "expenses";
  target: number | null;
  monthlyCost: number | null;
  months: number;
  /** Fields of the milestones. Null = the suggestion, shown as a list. */
  milestones: StepRow[] | null;
  /** The user changed the rows, so they no longer follow the target. Set by `applyPatch`. */
  ownMilestones: boolean;
  place: Place;
  accountIds: string[];
  extra: number | null;
  account: AccountDraft;
  yieldKind: YieldKind;
  share: number | null;
  cdiRate: number | null;
  fixedRate: number | null;
  planMode: "monthly" | "date";
  monthly: number | null;
  targetMonth: YearMonth | null;
};

/** What the draft is read against. */
export type Setup = {
  /** Accounts to choose from, including linked ones that were archived. */
  choices: AccountChoice[];
  /** Accounts already linked when the wizard opened. */
  linkedIds: string[];
  /** There was money outside the app before, so it goes on being counted next to the accounts. */
  keepsExtra: boolean;
};

export type StepProps = { draft: Draft; setup: Setup; onChange: (patch: Partial<Draft>) => void };

/** Months of expenses a reserve usually covers. */
export const RECOMMENDED_MONTHS = 6;

export const RESERVE_NAME = "Reserva de emergência";

export function createDraft(reserve: Reserve | null, accounts: Account[], today: IsoDate): Draft {
  const account: AccountDraft = { institution: null, color: null, name: RESERVE_NAME, named: false, other: false, balance: null };
  if (!reserve) {
    // Already checked for who picks "Usar uma conta que já tenho".
    const likely = accounts.filter((a) => /reserva/i.test(a.name)).map((a) => a.id);
    return {
      targetMode: "expenses",
      target: null,
      monthlyCost: null,
      months: RECOMMENDED_MONTHS,
      milestones: null,
      ownMilestones: false,
      place: "new",
      accountIds: likely,
      extra: null,
      account,
      yieldKind: "cdi",
      share: 1,
      cdiRate: DEFAULT_CDI_RATE,
      fixedRate: null,
      planMode: "monthly",
      monthly: null,
      targetMonth: null,
    };
  }
  const plan = toInput(reserve.plan, today);
  const rows = plan.milestones && toRows(plan.milestones, plan.target_cents);
  const own = rows !== null && !isSuggestion(rows, plan.target_cents);
  return {
    targetMode: "value",
    target: plan.target_cents,
    monthlyCost: null,
    months: RECOMMENDED_MONTHS,
    milestones: own ? rows : null,
    ownMilestones: own,
    // Never "new" here: saving another answer would open an account nobody asked for.
    place: plan.account_ids.length ? "existing" : "outside",
    accountIds: plan.account_ids,
    extra: plan.extra_cents || null,
    account,
    yieldKind: plan.yield_kind,
    share: plan.cdi_share,
    cdiRate: plan.cdi_rate,
    fixedRate: plan.fixed_rate || null,
    planMode: plan.plan_mode,
    monthly: plan.monthly_cents || null,
    targetMonth: plan.target_month,
  };
}

export function createSetup(reserve: Reserve | null, accounts: Account[]): Setup {
  const archived = reserve ? reserve.accounts.filter((linked) => !accounts.some((a) => a.id === linked.id)) : [];
  return { choices: [...accounts, ...archived], linkedIds: reserve?.plan.account_ids ?? [], keepsExtra: Boolean(reserve?.plan.extra_cents) };
}

export const targetOf = (draft: Draft) => (draft.targetMode === "value" ? (draft.target ?? 0) : (draft.monthlyCost ?? 0) * draft.months);

/** The draft after an answer. Every change goes through here, so the milestones follow the target however it changed. */
export function applyPatch(draft: Draft, patch: Partial<Draft>): Draft {
  const next = { ...draft, ...patch };
  const target = targetOf(next);
  if (patch.milestones !== undefined) next.ownMilestones = patch.milestones !== null && !isSuggestion(patch.milestones, target);
  else if (next.milestones && target !== targetOf(draft)) next.milestones = followTarget(next.milestones, next.ownMilestones, target);
  return next;
}

/** Existing accounts that hold the reserve. A new account joins the ones that were already linked. */
export function accountIdsOf(draft: Draft, setup: Setup): string[] {
  if (draft.place === "existing") return draft.accountIds;
  return draft.place === "new" ? draft.accountIds.filter((id) => setup.linkedIds.includes(id)) : [];
}

export const extraOf = (draft: Draft, setup: Setup) => (draft.place === "outside" || setup.keepsExtra ? (draft.extra ?? 0) : 0);

/** What is saved today, wherever it is. */
export function currentOf(draft: Draft, setup: Setup): number {
  const ids = accountIdsOf(draft, setup);
  const linked = setup.choices.reduce((sum, a) => (ids.includes(a.id) ? sum + a.balance_cents : sum), 0);
  return linked + extraOf(draft, setup) + (draft.place === "new" ? (draft.account.balance ?? 0) : 0);
}

export function buildInput(draft: Draft, setup: Setup): ReserveInput {
  const target = targetOf(draft);
  return {
    target_cents: target,
    extra_cents: extraOf(draft, setup),
    account_ids: accountIdsOf(draft, setup),
    yield_kind: draft.yieldKind,
    cdi_share: draft.share ?? 1,
    cdi_rate: draft.cdiRate ?? DEFAULT_CDI_RATE,
    fixed_rate: draft.fixedRate ?? 0,
    plan_mode: draft.planMode === "date" && draft.targetMonth ? "date" : "monthly",
    monthly_cents: draft.monthly ?? 0,
    target_month: draft.targetMonth,
    // Null keeps the saved plan on the suggestion when the target changes later.
    milestones: draft.milestones && !isSuggestion(draft.milestones, target) ? rowCents(draft.milestones) : null,
  };
}

export const buildAccount = ({ account }: Draft): NewReserveAccount => ({ name: account.name.trim(), institution: account.institution, color: account.color, balance_cents: account.balance ?? 0 });

export const annualOf = (draft: Draft, setup: Setup) => annualYield(buildInput(draft, setup));

/** Yield of one month on `cents`, before taxes. */
export const monthYield = (cents: number, annual: number) => (cents > 0 ? projectReserve(cents, 0, annual, 1)[1] - cents : 0);

/** Null while the monthly amount or the month is missing. */
export function forecastOf(draft: Draft, setup: Setup, today: IsoDate) {
  if (draft.planMode === "date" && !draft.targetMonth) return null;
  return forecastReserve(buildInput(draft, setup), currentOf(draft, setup), today);
}

export const draftMilestones = (draft: Draft, setup: Setup) => milestonesOf(buildInput(draft, setup), currentOf(draft, setup));

export const isComplete = (draft: Draft, setup: Setup) => currentOf(draft, setup) >= targetOf(draft);

export const hasLateMilestone = (draft: Draft) => Boolean(draft.milestones?.some((row) => isPastTarget(row, targetOf(draft))));

export function isStepValid(step: WizardStep, draft: Draft, setup: Setup, today: IsoDate): boolean {
  switch (step) {
    case "intro":
      return true;
    case "target":
      return targetOf(draft) > 0 && !hasLateMilestone(draft);
    case "place":
      return draft.place === "new" ? draft.account.name.trim() !== "" : draft.place === "outside" || draft.accountIds.length > 0;
    case "yield":
      return draft.yieldKind === "cdi" ? draft.share !== null && draft.cdiRate !== null : draft.yieldKind !== "fixed" || (draft.fixedRate ?? 0) > 0;
    case "plan":
      if (isComplete(draft, setup)) return true;
      return draft.planMode === "date" ? draft.targetMonth !== null && draft.targetMonth > monthOf(today) : (draft.monthly ?? 0) > 0;
    case "review":
      // The plan can be left for later.
      return (["target", "place", "yield"] as const).every((s) => isStepValid(s, draft, setup, today));
  }
}
