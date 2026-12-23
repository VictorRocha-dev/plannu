import { describe, expect, it } from "vitest";
import { PART_COLORS, type BudgetPlan } from "@/domain/budget";
import { activeParts, buildInput, createDraft, emptyParts, followUp, freeOf, isStepValid, nameError, newPart, percentOf, putPart, removePart, roomFor, setAmount, setPercent, setTotal, suggestDivision, togglePart, type Draft } from "@/features/budget/wizard/draft";

const key = (draft: Draft, name: string) => draft.parts.find((p) => p.name === name)!.key;
const amounts = (draft: Draft) => Object.fromEntries(activeParts(draft).map((p) => [p.name, p.amount]));
const add = (draft: Draft, name: string) => putPart(draft, { ...newPart(draft), name });
const put = (draft: Draft, name: string, cents: number | null) => setAmount(draft, key(draft, name), cents);

describe("creating a budget", () => {
  it("starts with the ready-made parts and no values", () => {
    const draft = createDraft(null);
    expect(draft.total).toBeNull();
    expect(amounts(draft)).toEqual({ "Contas fixas": null, "Dia a dia": null, Lazer: null, Guardar: null });
    expect(isStepValid("total", draft)).toBe(false);
    expect(isStepValid("parts", draft)).toBe(true);
  });

  it("suggests only the empty ready-made parts", () => {
    let draft = add(setTotal(createDraft(null), 400000), "Filhos");
    draft = suggestDivision(put(draft, "Dia a dia", 80000));
    expect(amounts(draft)).toEqual({ "Contas fixas": 200000, "Dia a dia": 80000, Lazer: 60000, Guardar: 40000, Filhos: null });
    expect(suggestDivision(draft)).toBe(draft);
  });

  it("has nothing to suggest when all the total is taken", () => {
    const draft = put(setTotal(createDraft(null), 400000), "Dia a dia", 400000);
    expect(suggestDivision(draft)).toBe(draft);
  });

  it("limits a part to what is left of the total", () => {
    let draft = setTotal(createDraft(null), 270000);
    draft = put(put(draft, "Contas fixas", 50000), "Dia a dia", 70000);
    expect(roomFor(draft, key(draft, "Lazer"))).toBe(150000);
    draft = put(draft, "Lazer", 200000);
    expect(amounts(draft).Lazer).toBe(150000);
    expect(freeOf(draft)).toBe(0);
    expect(amounts(put(draft, "Guardar", 100)).Guardar).toBeNull();
    // Less in one part makes room in the others.
    draft = put(draft, "Lazer", 100000);
    expect(amounts(put(draft, "Guardar", 90000)).Guardar).toBe(50000);
  });

  it("asks for a value above zero in every part", () => {
    let draft = suggestDivision(setTotal(createDraft(null), 400000));
    expect(isStepValid("amounts", draft)).toBe(true);
    for (const cents of [0, null]) {
      draft = put(draft, "Lazer", cents);
      expect(emptyParts(draft).map((p) => p.name)).toEqual(["Lazer"]);
      expect(isStepValid("amounts", draft)).toBe(false);
    }
    expect(isStepValid("amounts", togglePart(draft, key(draft, "Lazer")))).toBe(true);
  });

  it("has no limit of parts, and gives each new one a free color", () => {
    let draft = setTotal(createDraft(null), 100000);
    for (const name of ["Filhos", "Pets", "Viagem", "Saúde"]) draft = add(draft, name);
    for (const { name } of draft.parts) draft = put(draft, name, 10000);
    expect(isStepValid("review", draft)).toBe(true);
    const { parts } = buildInput(draft);
    expect(parts).toHaveLength(8);
    expect(new Set(parts.map((p) => p.color)).size).toBe(PART_COLORS.length);
  });

  it("keeps a new name, icon and color", () => {
    let draft = createDraft(null);
    draft = putPart(draft, { ...draft.parts[0], name: "Casa", icon: "leaf", color: PART_COLORS[5] });
    draft = put(setTotal(draft, 100000), "Casa", 30000);
    expect(buildInput(draft).parts[0]).toEqual({ id: null, name: "Casa", icon: "leaf", color: PART_COLORS[5], kind: "spending", amount_cents: 30000 });
  });

  it("refuses empty, repeated and reserved names", () => {
    const draft = createDraft(null);
    for (const name of ["", "Livre", " lazer "]) expect(nameError(draft, { ...newPart(draft), name })).not.toBeNull();
    const own = add(draft, "Viagem");
    expect(isStepValid("parts", own)).toBe(true);
    expect(removePart(own, key(own, "Viagem"))).toEqual(draft);
  });
});

describe("editing a budget", () => {
  const plan: BudgetPlan = {
    total_cents: 400000,
    parts: [
      { id: "10", name: "Contas", icon: "home", color: PART_COLORS[0], kind: "spending", amount_cents: 200000 },
      { id: "11", name: "Comida", icon: "cart", color: PART_COLORS[4], kind: "spending", amount_cents: 90000 },
    ],
  };

  it("saves the same plan when nothing changes", () => {
    expect(buildInput(createDraft(plan))).toEqual(plan);
  });

  it("offers Guardar only when no part is for it", () => {
    expect(createDraft(plan).parts.map((p) => [p.name, p.on])).toEqual([["Contas", true], ["Comida", true], ["Guardar", false]]);
    expect(createDraft({ ...plan, parts: [{ ...plan.parts[0], kind: "saving" }] }).parts).toHaveLength(1);
  });

  it("turns off a removed part, so it can come back", () => {
    const draft = removePart(createDraft(plan), "11");
    expect(buildInput(draft).parts.map((p) => p.id)).toEqual(["10"]);
    expect(buildInput(togglePart(draft, "11"))).toEqual(plan);
    expect(amounts(togglePart(setAmount(draft, "10", 350000), "11")).Comida).toBe(50000);
  });

  it("blocks when the total gets lower than the parts, which can then only go down", () => {
    let draft = setTotal(createDraft(plan), 150000);
    expect(followUp("total", draft)).toBe("amounts");
    expect(isStepValid("review", draft)).toBe(false);
    expect(amounts(setAmount(draft, "11", 95000)).Comida).toBe(90000);
    draft = setAmount(setAmount(draft, "11", 50000), "10", 100000);
    expect(amounts(draft)).toEqual({ Contas: 100000, Comida: 50000 });
    expect(followUp("total", draft)).toBeNull();
  });

  it("asks for the value of a new part", () => {
    expect(followUp("parts", createDraft(plan))).toBeNull();
    expect(followUp("parts", add(createDraft(plan), "Viagem"))).toBe("amounts");
  });
});

describe("dividing by percentage", () => {
  const share = (draft: Draft, name: string, percent: number | null) => setPercent(draft, key(draft, name), percent);
  const percents = (draft: Draft) => activeParts(draft).map((p) => percentOf(draft, p));

  it("turns the share of the total into an amount", () => {
    const draft = share(share(setTotal(createDraft(null), 350000), "Lazer", 0.2), "Guardar", 0.105);
    expect(amounts(draft)).toEqual({ "Contas fixas": null, "Dia a dia": null, Lazer: 70000, Guardar: 36750 });
    expect(percents(draft)).toEqual([null, null, 0.2, 0.105]);
    expect(amounts(share(draft, "Lazer", null)).Lazer).toBeNull();
  });

  it("works the share out of an amount in reais", () => {
    const draft = put(setTotal(createDraft(null), 300000), "Lazer", 100000);
    expect(percents(draft)).toEqual([null, null, 0.3333, null]);
  });

  it("follows a new total only where the share was typed", () => {
    let draft = put(share(setTotal(createDraft(null), 400000), "Lazer", 0.5), "Guardar", 50000);
    draft = setTotal(draft, 200000);
    expect(amounts(draft)).toMatchObject({ Lazer: 100000, Guardar: 50000 });
    expect(amounts(setTotal(put(draft, "Lazer", 30000), 400000)).Lazer).toBe(30000);
  });

  it("leaves no cents behind when the shares add up to 100%", () => {
    for (const total of [100001, 100003, 333333]) {
      let draft = setTotal(createDraft(null), total);
      for (const { name } of draft.parts) draft = share(draft, name, 0.25);
      expect(freeOf(draft)).toBe(0);
      expect(isStepValid("review", draft)).toBe(true);
      expect(percents(draft)).toEqual([0.25, 0.25, 0.25, 0.25]);
      expect(freeOf(setTotal(draft, total * 2 + 1))).toBe(0);
    }
  });

  it("lowers a share that does not fit to what is left", () => {
    let draft = share(share(setTotal(createDraft(null), 100000), "Contas fixas", 0.7), "Lazer", 0.5);
    expect(amounts(draft).Lazer).toBe(30000);
    expect(percents(draft)[2]).toBe(0.3);
    draft = share(draft, "Guardar", 0.1);
    expect(amounts(draft).Guardar).toBeNull();
  });
});
