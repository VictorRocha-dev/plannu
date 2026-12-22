import type { NewAccountDraft } from "@/components/finance/NewAccountFields";
import { findInstitution } from "@/config/institutions";
import type { IsoDate } from "@/domain/dates";
import type { AssetClass } from "@/domain/investments";
import type { Account } from "@/domain/types";
import type { MoneySide, NewInvestmentAccount } from "@/server/api/investments";
import { CLASS_ORDER } from "../classes";
import { entryReady, entryTotal, type Entry } from "../entry";

// The first visit: where the investments are, which kinds the person has or wants, and what is already there. Pure functions.

/** A kind of investment is a step of its own, to add what the person already has of it. */
export type OnboardingStep = "intro" | "place" | "classes" | AssetClass | "review";

/** "new": an account to open (the usual answer). "existing": an account of the app that becomes one. */
type Place = "new" | "existing";

export const INVESTMENTS_NAME = "Investimentos";

type AccountRef = Pick<Account, "id" | "name" | "institution" | "color" | "balance_cents">;

export type Draft = {
  place: Place;
  existingId: string | null;
  account: NewAccountDraft;
  /** Kinds picked, in the order of CLASS_ORDER. */
  classes: AssetClass[];
  /** "Ainda não tenho, quero só acompanhar". */
  watchOnly: boolean;
  /** Everything added so far, of every kind. Only the kinds still picked count. */
  entries: Entry[];
};

/** What the draft is read against. Taken once, when the steps open. */
export type Setup = {
  today: IsoDate;
  /** Accounts that can hold the investments: not of the reserve. */
  others: AccountRef[];
  /** Some accounts were left out of `others` because they hold the reserve. */
  reserveHidden: boolean;
  /** Accounts already holding investments, when the steps run again: the usual answer is one of them. */
  investmentIds: string[];
};

/** The reserve's accounts are never offered: the same money would count twice. The investment accounts come first. */
export function createSetup(accounts: Account[], reserveIds: string[], today: IsoDate, investmentIds: string[] = []): Setup {
  const others = accounts.filter((a) => !reserveIds.includes(a.id));
  const linked = investmentIds.filter((id) => others.some((a) => a.id === id));
  return {
    today,
    others: [...others.filter((a) => linked.includes(a.id)), ...others.filter((a) => !linked.includes(a.id))],
    reserveHidden: accounts.some((a) => reserveIds.includes(a.id)),
    investmentIds: linked,
  };
}

/** A new account, or, when the steps run again, the account the investments are already in (never a second one by default). */
export function createDraft(setup?: Pick<Setup, "investmentIds">): Draft {
  const current = setup?.investmentIds[0] ?? null;
  return {
    place: current === null ? "new" : "existing",
    existingId: current,
    account: { institution: null, color: null, name: INVESTMENTS_NAME, named: false, other: false },
    classes: [],
    watchOnly: false,
    entries: [],
  };
}

/** The steps of this run, with one for each kind picked. An account opened in this run is not asked for again. */
export function stepsOf(draft: Draft, created: string | null): OnboardingStep[] {
  const kinds = draft.watchOnly ? [] : CLASS_ORDER.filter((c) => draft.classes.includes(c));
  return ["intro", ...(created === null ? (["place"] as const) : []), "classes", ...kinds, "review"];
}

/** Picks or drops a kind. Picking one leaves "só acompanhar". What was added to a kind dropped stays, in case it comes back. */
export function toggleClass(draft: Draft, assetClass: AssetClass): Draft {
  const picked = draft.classes.includes(assetClass);
  const classes = picked ? draft.classes.filter((c) => c !== assetClass) : CLASS_ORDER.filter((c) => c === assetClass || draft.classes.includes(c));
  return { ...draft, classes, watchOnly: false };
}

/** "Só acompanhar" leaves every kind. */
export const toggleWatchOnly = (draft: Draft): Draft => (draft.watchOnly ? { ...draft, watchOnly: false } : { ...draft, watchOnly: true, classes: [] });

/** What will be saved: the entries of the kinds still picked. */
export const activeEntries = (draft: Draft) => (draft.watchOnly ? [] : draft.entries.filter((e) => draft.classes.includes(e.class)));

export const entriesOf = (draft: Draft, assetClass: AssetClass) => draft.entries.filter((e) => e.class === assetClass);

/** Adds the entry, or replaces the one with the same key. */
export function saveEntry(draft: Draft, entry: Entry): Draft {
  const known = draft.entries.some((e) => e.key === entry.key);
  return { ...draft, entries: known ? draft.entries.map((e) => (e.key === entry.key ? entry : e)) : [...draft.entries, entry] };
}

export const removeEntry = (draft: Draft, key: string): Draft => ({ ...draft, entries: draft.entries.filter((e) => e.key !== key) });

/** The account the investments go to: the one this run opened, or the one picked. */
export const targetOf = (draft: Draft, created: string | null) => created ?? (draft.place === "existing" ? draft.existingId : null);

export const targetName = (draft: Draft, setup: Setup) => (draft.place === "new" ? draft.account.name.trim() : (setup.others.find((a) => a.id === draft.existingId)?.name ?? ""));

/** Bank of the account the investments go to, by its name. */
export function bankOf(draft: Draft, setup: Setup): string | null {
  const institution = draft.place === "new" ? draft.account.institution : setup.others.find((a) => a.id === draft.existingId)?.institution;
  return findInstitution(institution)?.name ?? null;
}

/**
 * The first steps are about what the person already has. In an account of the app the money is already in its balance; in a
 * new one it was invested before the app, so the account grows by it and the others do not change.
 */
export const moneySideOf = (draft: Draft): MoneySide => (draft.place === "existing" ? { type: "here" } : { type: "before" });

export const totalOf = (entries: Entry[]) => entries.reduce((sum, e) => sum + entryTotal(e), 0);

/** Steps after this one, the review included. */
export const remainingAfter = (step: OnboardingStep, steps: OnboardingStep[]) => steps.length - 1 - steps.indexOf(step);

export function isStepValid(step: OnboardingStep, draft: Draft, setup: Setup, created: string | null): boolean {
  switch (step) {
    case "intro":
      return true;
    case "place":
      return created !== null || (draft.place === "new" ? draft.account.name.trim() !== "" : draft.existingId !== null);
    case "classes":
      return draft.watchOnly || draft.classes.length > 0;
    case "review":
      return isStepValid("place", draft, setup, created) && isStepValid("classes", draft, setup, created) && activeEntries(draft).every((e) => entryReady(e, setup.today));
    default:
      // A kind may be skipped: nothing added is a valid answer.
      return entriesOf(draft, step).every((e) => entryReady(e, setup.today));
  }
}

export const buildAccount = ({ account }: Draft): NewInvestmentAccount => ({ name: account.name.trim(), institution: account.institution, color: account.color });

/** Accounts to keep linked to the investments once the chosen one is in; null when it already is (nothing to save). */
export function linkedAfter(setup: Pick<Setup, "investmentIds">, id: string): string[] | null {
  return setup.investmentIds.includes(id) ? null : [...setup.investmentIds, id];
}
