import { describe, expect, it } from "vitest";
import { defaultMilestones } from "@/domain/reserve";
import { applyPatch, buildInput, createDraft, createSetup, draftMilestones, hasLateMilestone, targetOf, type Draft } from "@/features/reserve/wizard/draft";
import { rowCents, suggestedRows } from "@/features/reserve/wizard/milestones";
import type { Reserve } from "@/server/api/reserve";

const TODAY = "2026-12-14";
const setup = createSetup(null, []);
const reais = (value: number) => value * 100;

/** New reserve of R$ 5.000 a month, with the milestone fields open and untouched. */
function open(): Draft {
  const draft = applyPatch(createDraft(null, [], TODAY), { targetMode: "expenses", monthlyCost: reais(5000) });
  return applyPatch(draft, { milestones: suggestedRows(targetOf(draft)) });
}

/** `open` with the first step changed to R$ 700. */
function edited(): Draft {
  const draft = open();
  return applyPatch(draft, { milestones: draft.milestones!.map((row, i) => (i === 0 ? { ...row, cents: reais(700) } : row)) });
}

/** Digit by digit, as the money field reports it. */
const type = (draft: Draft, cents: number) => [...String(cents)].reduce((d, _, i, digits) => applyPatch(d, { monthlyCost: Number(digits.slice(0, i + 1).join("")) }), applyPatch(draft, { monthlyCost: null }));

const below = (target: number) => defaultMilestones(target).filter((v) => v < target);
const saved = (draft: Draft) => buildInput(draft, setup).milestones;

describe("milestones of the reserve wizard", () => {
  it("covers 6 months unless another number is picked", () => {
    expect(createDraft(null, [], TODAY).months).toBe(6);
    expect(targetOf(open())).toBe(reais(30000));
  });

  it("starts on the cost of a month and on a new account, even when there is one named after the reserve", () => {
    const savings = { id: "3", name: "Itaú - Reserva" } as Parameters<typeof createDraft>[1][number];
    expect(createDraft(null, [savings], TODAY)).toMatchObject({ targetMode: "expenses", place: "new", accountIds: ["3"] });
  });

  it("makes untouched rows again for every target", () => {
    let draft = open();
    for (const months of [9, 12, 6]) {
      draft = applyPatch(draft, { months });
      expect(rowCents(draft.milestones!)).toEqual(below(reais(5000) * months));
      expect(draft.ownMilestones).toBe(false);
      expect(saved(draft)).toBeNull();
    }
    expect(draftMilestones(draft, setup).map((m) => m.cents)).toEqual(defaultMilestones(reais(30000)));
  });

  it("follows a typed value and the switch between the two ways of setting it", () => {
    let draft = applyPatch(open(), { targetMode: "value" });
    expect(targetOf(draft)).toBe(0);
    draft = applyPatch(draft, { target: reais(12000) });
    expect(rowCents(draft.milestones!)).toEqual(below(reais(12000)));
    draft = applyPatch(draft, { targetMode: "expenses" });
    expect(rowCents(draft.milestones!)).toEqual(below(reais(30000)));
  });

  it("keeps following after the field was emptied and typed again", () => {
    const draft = type(open(), reais(2500));
    expect(draft.ownMilestones).toBe(false);
    expect(rowCents(draft.milestones!)).toEqual(below(reais(15000)));
    expect(saved(draft)).toBeNull();
  });

  it("keeps the user's rows and leaves out the ones the target went below", () => {
    const draft = applyPatch(edited(), { months: 3 });
    expect(draft.ownMilestones).toBe(true);
    expect(saved(draft)).toEqual([reais(700), ...below(reais(30000)).slice(1).filter((v) => v < reais(15000))]);
    expect(hasLateMilestone(draft)).toBe(false);
  });

  it("does not lose the user's rows while the value is typed", () => {
    const before = edited();
    const after = type(before, reais(5000));
    expect(after.ownMilestones).toBe(true);
    expect(saved(after)).toEqual(saved(before));
  });

  it("keeps the user's choice of no steps through a target that suggests none", () => {
    const draft = type(applyPatch(open(), { milestones: [] }), reais(5000));
    expect(draft.ownMilestones).toBe(true);
    expect(saved(draft)).toEqual([]);
  });

  it("blocks a row typed past the target instead of hiding it", () => {
    const draft = open();
    expect(hasLateMilestone(applyPatch(draft, { milestones: [...draft.milestones!, { key: 99, cents: reais(40000) }] }))).toBe(true);
  });

  it("goes back to the suggestion, by the button or by undoing the edit", () => {
    const reset = applyPatch(applyPatch(edited(), { milestones: null }), { months: 12 });
    expect(reset).toMatchObject({ milestones: null, ownMilestones: false });
    expect(draftMilestones(reset, setup).map((m) => m.cents)).toEqual(defaultMilestones(reais(60000)));

    const draft = edited();
    const undone = applyPatch(draft, { milestones: draft.milestones!.map((row, i) => (i === 0 ? { ...row, cents: reais(500) } : row)) });
    expect(undone.ownMilestones).toBe(false);
    expect(saved(undone)).toBeNull();
    expect(rowCents(applyPatch(undone, { months: 12 }).milestones!)).toEqual(below(reais(60000)));
  });

  it("treats a removed row as a change, and an empty one as nothing", () => {
    const draft = open();
    const removed = applyPatch(draft, { milestones: draft.milestones!.slice(1) });
    expect(removed.ownMilestones).toBe(true);
    expect(saved(removed)).toEqual(below(reais(30000)).slice(1));
    expect(saved(applyPatch(draft, { milestones: [...draft.milestones!, { key: 99, cents: null }] }))).toBeNull();
  });

  it("reads a saved copy of the suggestion as the suggestion, and other steps as the user's", () => {
    const plan = { target_cents: reais(30000), extra_cents: 0, account_ids: [], yield_kind: "none", cdi_share: 1, cdi_rate: 0, fixed_rate: 0, plan_mode: "monthly", monthly_cents: 0, target_month: null, celebrated_cents: 0, yield_since: TODAY } as const;
    const reserve = (milestones: number[]): Reserve => ({ plan: { ...plan, account_ids: [], milestones }, accounts: [], current_cents: 0, pending_yield_cents: 0 });
    expect(createDraft(reserve(defaultMilestones(reais(30000))), [], TODAY)).toMatchObject({ milestones: null, ownMilestones: false });
    expect(createDraft(reserve([reais(10000), reais(30000)]), [], TODAY)).toMatchObject({ milestones: [{ cents: reais(10000) }], ownMilestones: true });
  });
});
