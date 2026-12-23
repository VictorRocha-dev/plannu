import { nextColor, PART_PRESETS, suggestAmounts, type BudgetPart, type BudgetPlan, type PartPreset } from "@/domain/budget";
import type { BudgetInput } from "@/server/api/budget";

// What the user has answered so far, and everything the steps read from it. Pure functions.

export type BudgetStep = "intro" | "total" | "parts" | "amounts" | "review";
/** Creating goes through these in order; the review is only for editing. */
export const CREATE_STEPS: BudgetStep[] = ["intro", "total", "parts", "amounts"];

export const MAX_NAME = 30;

export type PartDraft = Pick<BudgetPart, "name" | "icon" | "color" | "kind"> & {
  /** The saved id, or "new-N" until it is saved. */
  key: string;
  id: string | null;
  /** Key of the ready-made part it started from. A saved part has none. */
  preset: string | null;
  /** A part that is off keeps its answers, in case it comes back. */
  on: boolean;
  amount: number | null;
  /** Share of the total the user typed, as a fraction (0.2 = 20%). Null when the amount was typed in reais. */
  percent: number | null;
};

export type Draft = { total: number | null; parts: PartDraft[] };

export type StepProps = { draft: Draft; onChange: (draft: Draft) => void };

const sum = (values: number[]) => values.reduce((total, v) => total + v, 0);

const fromPreset = ({ key: preset, name, icon, color, kind }: PartPreset, key: string, on: boolean): PartDraft => ({ key, id: null, preset, name, icon, color, kind, on, amount: null, percent: null });

export function createDraft(plan: BudgetPlan | null): Draft {
  if (!plan) return { total: null, parts: PART_PRESETS.map((preset, i) => fromPreset(preset, `new-${i + 1}`, true)) };
  const saved = plan.parts.map(({ id, name, icon, color, kind, amount_cents }): PartDraft => ({ key: id, id, preset: null, name, icon, color, kind, on: true, amount: amount_cents, percent: null }));
  const saving = PART_PRESETS.find((p) => p.kind === "saving");
  if (saving && !saved.some((p) => p.kind === "saving")) saved.push({ ...fromPreset(saving, "new-0", false), color: nextColor(saved.map((p) => p.color)) });
  return { total: plan.total_cents, parts: saved };
}

export const activeParts = (draft: Draft) => draft.parts.filter((p) => p.on);

export const presetOf = (part: PartDraft) => PART_PRESETS.find((p) => p.key === part.preset);

// Answers. Each one returns the next draft.

/** The parts that were given in percent follow the new total; the ones in reais stay. */
export const setTotal = (draft: Draft, total: number | null): Draft =>
  activeParts(draft).reduce((next, p) => (p.percent === null ? next : setPercent(next, p.key, p.percent)), {
    ...draft,
    total,
    // Emptied first, so the old amounts do not take the room of the new ones.
    parts: draft.parts.map((p) => (p.on && p.percent !== null ? { ...p, amount: null } : p)),
  });

/** A part that comes back keeps only what still fits. */
export const togglePart = (draft: Draft, key: string): Draft => ({
  ...draft,
  parts: draft.parts.map((p) => (p.key === key ? { ...p, on: !p.on, ...(p.on ? {} : { amount: Math.min(p.amount ?? 0, roomFor(draft, key)) || null, percent: null }) } : p)),
});

/** A blank part, which is in the draft only after `putPart`. */
export const newPart = (draft: Draft): PartDraft => ({
  key: `new-${1 + Math.max(0, ...draft.parts.map((p) => Number(/^new-(\d+)$/.exec(p.key)?.[1] ?? 0)))}`,
  id: null,
  preset: null,
  name: "",
  icon: "star",
  color: nextColor(activeParts(draft).map((p) => p.color)),
  kind: "spending",
  on: true,
  amount: null,
  percent: null,
});

/** Adds the part, or replaces the one with the same key. */
export const putPart = (draft: Draft, part: PartDraft): Draft => ({
  ...draft,
  parts: draft.parts.some((p) => p.key === part.key) ? draft.parts.map((p) => (p.key === part.key ? part : p)) : [...draft.parts, part],
});

/** Only a part made by the user and not saved yet leaves the list; the others are turned off. */
export const removePart = (draft: Draft, key: string): Draft => ({
  ...draft,
  parts: draft.parts.filter((p) => p.key !== key || p.id !== null || p.preset !== null).map((p) => (p.key === key ? { ...p, on: false } : p)),
});

/** What a part can take: the total minus the other parts. */
export const roomFor = (draft: Draft, key: string) => Math.max(0, (draft.total ?? 0) - sum(activeParts(draft).map((p) => (p.key === key ? 0 : (p.amount ?? 0)))));

/** A part never takes more than its room. If a lower total already left it past that, it can only go down. */
export function setAmount(draft: Draft, key: string, typed: number | null): Draft {
  const limit = Math.max(roomFor(draft, key), draft.parts.find((p) => p.key === key)?.amount ?? 0);
  const amount = typed === null || limit === 0 ? null : Math.min(typed, limit);
  return { ...draft, parts: draft.parts.map((p) => (p.key === key ? { ...p, amount, percent: null } : p)) };
}

/** The same, with the amount given as a share of the total. What does not fit is lowered, and is an amount from then on. */
export function setPercent(draft: Draft, key: string, percent: number | null): Draft {
  const others = activeParts(draft).filter((p) => p.key !== key);
  const wanted = percent === null ? null : Math.round((draft.total ?? 0) * percent);
  // The parts add up to 100%: the last one takes the cents that rounding left behind.
  const whole = percent !== null && others.every((p) => p.percent !== null) && Math.abs(others.reduce((sum, p) => sum + (p.percent ?? 0), percent) - 1) < 1e-9;
  const next = setAmount(draft, key, whole ? roomFor(draft, key) : wanted);
  const amount = next.parts.find((p) => p.key === key)?.amount ?? 0;
  const fits = Math.abs((wanted ?? 0) - amount) <= draft.parts.length;
  return { ...next, parts: next.parts.map((p) => (p.key === key ? { ...p, percent: fits ? percent : null } : p)) };
}

/** What a part takes of the total, as typed or worked out from its amount. */
export const percentOf = (draft: Draft, part: PartDraft) => part.percent ?? (part.amount && draft.total ? Math.round((part.amount / draft.total) * 10000) / 10000 : null);

/** Fills the empty ready-made parts. The same draft when there is nothing to fill or no room for it. */
export function suggestDivision(draft: Draft): Draft {
  const open = emptyParts(draft).flatMap((p) => presetOf(p) ?? []);
  const amounts = suggestAmounts(draft.total ?? 0, partsTotal(draft), open.map((p) => p.percent));
  if (!amounts.some((v) => v > 0)) return draft;
  const filled = new Map(open.map((p, i) => [p.key, amounts[i]]));
  return { ...draft, parts: draft.parts.map((p) => (p.on && p.preset && !p.amount ? { ...p, amount: filled.get(p.preset) || null, percent: null } : p)) };
}

// What the steps read.

export const partsTotal = (draft: Draft) => sum(activeParts(draft).map((p) => p.amount ?? 0));

/** What is left for "Livre". Negative when the parts go past the total. */
export const freeOf = (draft: Draft) => (draft.total ?? 0) - partsTotal(draft);

/** Parts still without an amount; zero is not one. */
export const emptyParts = (draft: Draft) => activeParts(draft).filter((p) => !p.amount);

/** Why the name of a part cannot be used, by the same rules of the server. */
export function nameError(draft: Draft, part: PartDraft): string | null {
  const plain = (name: string) => name.trim().toLowerCase();
  const name = plain(part.name);
  if (!name) return "Dê um nome para esta parte.";
  if (name.length > MAX_NAME) return `Use até ${MAX_NAME} letras.`;
  if (name === "livre") return "“Livre” já é o nome do que sobra. Escolha outro.";
  return activeParts(draft).some((p) => p.key !== part.key && plain(p.name) === name) ? "Outra parte já tem esse nome." : null;
}

export function isStepValid(step: BudgetStep, draft: Draft): boolean {
  const parts = activeParts(draft);
  switch (step) {
    case "intro":
      return true;
    case "total":
      return (draft.total ?? 0) > 0;
    case "parts":
      return parts.length > 0 && parts.every((p) => nameError(draft, p) === null);
    case "amounts":
      return emptyParts(draft).length === 0 && freeOf(draft) >= 0;
    case "review":
      return (["total", "parts", "amounts"] as const).every((s) => isStepValid(s, draft));
  }
}

/** While editing, a new part or a lower total opens the amounts before it can be saved. */
export const followUp = (step: BudgetStep, draft: Draft): BudgetStep | null => ((step === "total" || step === "parts") && !isStepValid("amounts", draft) ? "amounts" : null);

export const buildInput = (draft: Draft): BudgetInput => ({
  total_cents: draft.total ?? 0,
  parts: activeParts(draft).map(({ id, name, icon, color, kind, amount }) => ({ id, name: name.trim(), icon, color, kind, amount_cents: amount ?? 0 })),
});
