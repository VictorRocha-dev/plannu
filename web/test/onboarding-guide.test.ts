import { describe, expect, it } from "vitest";
import { guideOffer, hasData } from "@/domain/onboarding";
import { accountOps, addTag, applyResults, cardOps, categoryOps, createDraft, failures, isStepValid, newAccount, newCard, newCategory, patch, tagOps, takeOut, totals, visible, withMark, type Draft, type Existing } from "@/features/onboarding/draft";
import { CATEGORY_PRESETS } from "@/features/onboarding/presets";

const none: Existing = { accounts: [], cards: [], categories: [], tags: [] };
const category = (over: Partial<Existing["categories"][number]>): Existing["categories"][number] => ({ id: "c1", name: "Mercado", kind: "expense", color: "22c55e", icon: "cart", parent_id: null, archived: 0, system_key: null, ...over });

describe("who is offered the guide", () => {
  const empty = { accounts: 0, cards: 0, categories: 0 };
  it("sends a new account that never touched it", () => expect(guideOffer("pending", empty)).toBe("start"));
  it("never pushes someone who already has data", () => {
    expect(guideOffer("pending", { ...empty, accounts: 1 })).toBeNull();
    expect(hasData({ ...empty, categories: 2 })).toBe(true);
  });
  it("leads back, quietly, whoever left it for later", () => {
    expect(guideOffer("dismissed", empty)).toBe("resume");
    expect(guideOffer("dismissed", { ...empty, accounts: 3 })).toBe("resume");
  });
  it("leaves alone whoever finished it", () => expect(guideOffer("done", empty)).toBeNull());
});

describe("the draft", () => {
  it("suggests every default category, all selected, and no tag", () => {
    const draft = createDraft(none);
    expect(draft.categories).toHaveLength(CATEGORY_PRESETS.length);
    expect(draft.categories.every((c) => c.on && !c.id)).toBe(true);
    expect(draft.tags.length).toBeGreaterThan(0);
    expect(draft.tags.some((t) => t.on)).toBe(false);
    expect(new Set(CATEGORY_PRESETS.map((p) => `${p.kind}:${p.name}`)).size).toBe(CATEGORY_PRESETS.length);
  });

  it("adopts what already exists instead of suggesting it twice", () => {
    const draft = createDraft({ ...none, categories: [category({ name: "mercado" }), category({ id: "c2", name: "Dízimo" }), category({ id: "sys", name: "Transferências", system_key: "transfer", kind: "system" })], tags: [{ id: "t1", name: "viagem", usage: 0 }] });
    expect(draft.categories.filter((c) => c.name.toLowerCase() === "mercado")).toHaveLength(1);
    expect(draft.categories.find((c) => c.id === "c1")?.on).toBe(true);
    expect(draft.categories.find((c) => c.id === "c2")?.name).toBe("Dízimo");
    expect(draft.categories.some((c) => c.id === "sys")).toBe(false);
    expect(draft.tags.filter((t) => t.name.toLowerCase() === "viagem")).toHaveLength(1);
  });

  it("validates each step", () => {
    let draft = createDraft(none);
    expect(isStepValid("welcome", draft)).toBe(true);
    expect(isStepValid("accounts", draft)).toBe(false);
    draft = { ...draft, accounts: [newAccount("nubank")] };
    expect(isStepValid("accounts", draft)).toBe(true);
    draft = { ...draft, accounts: [newAccount(null)] };
    expect(isStepValid("accounts", draft)).toBe(false);
    expect(isStepValid("cards", { ...draft, cards: [newCard("nubank", null)] })).toBe(false);
    const card = { ...newCard("nubank", null), closing: "5", due: "12" };
    expect(isStepValid("cards", { ...draft, cards: [card] })).toBe(true);
    expect(isStepValid("cards", { ...draft, cards: [{ ...card, due: "40" }] })).toBe(false);
    expect(isStepValid("income", draft)).toBe(true);
    expect(isStepValid("expenses", draft)).toBe(true);
    const noIncome = { ...draft, categories: draft.categories.map((c) => (c.kind === "income" ? { ...c, on: false } : c)) };
    expect(isStepValid("income", noIncome)).toBe(false);
    expect(isStepValid("expenses", noIncome)).toBe(true);
    expect(isStepValid("tags", draft)).toBe(false);
    expect(isStepValid("tags", { ...draft, tags: addTag(draft.tags, "Faculdade") })).toBe(true);
  });

  it("the name follows the chosen institution until the person types one", () => {
    const first = newAccount("itau");
    expect(first.name).toBe("Itaú");
    const other = withMark(newAccount(null), { institution: "bb", color: null });
    expect(other).toMatchObject({ name: "Banco do Brasil", institution: "bb" });
    expect(withMark(other, { institution: "caixa", color: null }).name).toBe("Caixa");
    const typed = { ...other, name: "Conta do trabalho", named: true };
    expect(withMark(typed, { institution: "caixa", color: null })).toMatchObject({ name: "Conta do trabalho", institution: "caixa" });
    // A custom icon is not an institution: the name stays.
    expect(withMark(other, { institution: "cofrinho", color: "ef4444" })).toMatchObject({ name: "Banco do Brasil", color: "ef4444" });
    const card = withMark(newCard(null, null), { institution: "nubank", color: null });
    expect(card.name).toBe("Nubank");
    expect(withMark({ ...card, name: "Roxinho", named: true }, { institution: "itau", color: null }).name).toBe("Roxinho");
  });

  it("names a cash account and keeps the wallet mark", () => {
    const wallet = newAccount("carteira", "cash");
    expect(wallet).toMatchObject({ name: "Carteira", kind: "cash", institution: "carteira" });
    expect(newAccount("itau").name).toBe("Itaú");
  });

  it("a tag typed twice, in any case, is turned on once", () => {
    const tags = addTag(addTag(createDraft(none).tags, "viagem"), "  VIAGEM ");
    expect(tags.filter((t) => t.name.toLowerCase() === "viagem")).toHaveLength(1);
    expect(tags.find((t) => t.name === "Viagem")?.on).toBe(true);
    expect(addTag(tags, "   ")).toBe(tags);
  });
});

describe("saving a step", () => {
  const drafted = (): Draft => ({ ...createDraft(none), accounts: [{ ...newAccount("nubank"), balance: 1500 }, newAccount("itau")] });

  it("creates what is new, with the opening balance", () => {
    const ops = accountOps(drafted());
    expect(ops.map((o) => [o.id, o.remove ?? false, o.input.name, o.input.initial_balance_cents])).toEqual([[null, false, "Nubank", 1500], [null, false, "Itaú", 0]]);
  });

  it("asking again updates by id and never creates twice", () => {
    const draft = drafted();
    const saved = applyResults(draft.accounts, draft.accounts.map((a, i) => ({ key: a.key, id: `id-${i}` })));
    const again = accountOps({ ...draft, accounts: saved.map((a) => ({ ...a, funded: true })) });
    expect(again.map((o) => o.id)).toEqual(["id-0", "id-1"]);
    expect(again.every((o) => o.input.initial_balance_cents === undefined)).toBe(true);
  });

  it("keeps what was refused, with its message, and the rest saved", () => {
    const draft = drafted();
    const [a, b] = draft.accounts;
    const results = [{ key: a.key, id: "x" }, { key: b.key, error: "Já existe uma conta com esse nome." }];
    const next = applyResults(draft.accounts, results);
    expect(next.map((i) => [i.id, i.error])).toEqual([["x", null], [null, "Já existe uma conta com esse nome."]]);
    expect(failures(results)).toBe(1);
    expect(patch(next, b.key, { name: "Outro" })[1].error).toBeNull();
  });

  it("an item taken out leaves only after the step is confirmed, and one never saved just goes", () => {
    const draft = drafted();
    const withId = applyResults(draft.accounts, [{ key: draft.accounts[0].key, id: "x" }]);
    const taken = takeOut(takeOut(withId, withId[0].key), withId[1].key);
    expect(taken).toHaveLength(1);
    expect(visible(taken)).toHaveLength(0);
    const ops = accountOps({ ...draft, accounts: taken });
    expect(ops).toEqual([expect.objectContaining({ id: "x", remove: true })]);
    expect(applyResults(taken, [{ key: taken[0].key, removed: true }])).toEqual([]);
  });

  it("a card pays from the saved id of its account", () => {
    const draft = drafted();
    const accounts = applyResults(draft.accounts, [{ key: draft.accounts[0].key, id: "acc-1" }]);
    const card = { ...newCard("nubank", accounts[0].key), closing: "5", due: "12", limit: 300000 };
    const [op] = cardOps({ ...draft, accounts, cards: [card] });
    expect(op.input).toMatchObject({ payment_account_id: "acc-1", closing_day: 5, due_day: 12, limit_cents: 300000, name: "Nubank" });
    expect(cardOps({ ...draft, cards: [{ ...card, accountKey: "gone" }] })[0].input.payment_account_id).toBeNull();
  });

  it("categories: unticked ones that were never saved send nothing; saved ones leave", () => {
    const draft = createDraft({ ...none, categories: [category({})] });
    const unticked = { ...draft, categories: draft.categories.map((c) => (c.name === "Pets" || c.id === "c1" ? { ...c, on: false } : c)) };
    const ops = categoryOps(unticked, "expense");
    expect(ops.some((o) => o.input.name === "Pets")).toBe(false);
    expect(ops.find((o) => o.id === "c1")?.remove).toBe(true);
    expect(ops.find((o) => o.input.name === "Moradia")).toMatchObject({ id: null, remove: false, input: { kind: "expense", icon: "home" } });
    const afterRemoval = applyResults(unticked.categories, [{ key: "cat-expense-Mercado", removed: true }]);
    expect(afterRemoval.find((c) => c.key === "cat-expense-Mercado")).toMatchObject({ id: null, on: false });
    expect(newCategory({ name: "  Dízimo ", icon: "money", color: "16a34a" }, "income")).toMatchObject({ name: "Dízimo", kind: "income", icon: "money", on: true });
    expect(categoryOps(unticked, "income").every((o) => o.input.kind === "income")).toBe(true);
  });

  it("tags and the totals of the done screen", () => {
    const draft = { ...createDraft(none), tags: addTag(createDraft(none).tags, "Faculdade") };
    const ops = tagOps(draft);
    expect(ops).toEqual([expect.objectContaining({ id: null, remove: false, input: { name: "Faculdade" } })]);
    const saved = { ...draft, tags: applyResults(draft.tags, [{ key: ops[0].key, id: "t1" }]) };
    expect(totals(saved)).toEqual({ accounts: 0, cards: 0, categories: 0, tags: 1 });
  });
});
