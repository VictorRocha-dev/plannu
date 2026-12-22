import { describe, expect, it } from "vitest";
import type { Account } from "@/domain/types";
import { entryInput, entryMove, entryReady, entryTotal, fixedName, newEntry, patchEntry, suggestedSide, dateProblem } from "@/features/investments/entry";
import {
  activeEntries,
  createDraft,
  createSetup,
  isStepValid,
  linkedAfter,
  moneySideOf,
  remainingAfter,
  removeEntry,
  saveEntry,
  stepsOf,
  targetOf,
  toggleClass,
  toggleWatchOnly,
} from "@/features/investments/onboarding/draft";

const TODAY = "2026-12-14";

const account = (id: string, patch: Partial<Account> = {}): Account =>
  ({ id, name: `Conta ${id}`, kind: "checking", institution: null, color: null, balance_cents: 0, include_in_total: 1, archived: 0, ...patch }) as Account;

const everyday = account("1", { name: "Nubank", institution: "nubank" });
const reserve = account("2", { name: "Reserva", kind: "savings" });
const petr4 = { symbol: "PETR4", name: "Petrobras PN", class: "stock" as const, price: 32.1, change: null, sector: "Petróleo" };

describe("first steps: where the investments are", () => {
  it("opens a new account by default, and never offers the reserve's", () => {
    const setup = createSetup([everyday, reserve], ["2"], TODAY);
    expect(createDraft().place).toBe("new");
    expect(setup.others.map((a) => a.id)).toEqual(["1"]);
    expect(setup.reserveHidden).toBe(true);
  });

  it("needs an account picked when using one of the app", () => {
    const setup = createSetup([everyday], [], TODAY);
    const draft = { ...createDraft(), place: "existing" as const };
    expect(isStepValid("place", draft, setup, null)).toBe(false);
    expect(isStepValid("place", { ...draft, existingId: "1" }, setup, null)).toBe(true);
    expect(targetOf({ ...draft, existingId: "1" }, null)).toBe("1");
  });

  it("skips the question once the account exists, so a retry does not open another one", () => {
    expect(stepsOf(createDraft(), null)).toContain("place");
    expect(stepsOf(createDraft(), "99")).not.toContain("place");
    expect(targetOf(createDraft(), "99")).toBe("99");
  });
});

describe("first steps again, from the menu", () => {
  const xp = account("5", { name: "XP", kind: "investment" });
  const setup = createSetup([everyday, xp, reserve], ["2"], TODAY, ["5"]);

  it("offers the account the investments are already in first, and picks it", () => {
    expect(setup.others.map((a) => a.id)).toEqual(["5", "1"]);
    expect(createDraft(setup)).toMatchObject({ place: "existing", existingId: "5" });
    expect(createDraft().place).toBe("new");
  });

  it("saves nothing for that account, and adds another one next to it", () => {
    expect(linkedAfter(setup, "5")).toBeNull();
    expect(linkedAfter(setup, "1")).toEqual(["5", "1"]);
    expect(linkedAfter(createSetup([everyday], [], TODAY), "1")).toEqual(["1"]);
  });

  it("forgets an investment account that holds the reserve", () => {
    expect(createSetup([everyday, reserve], ["2"], TODAY, ["2"]).investmentIds).toEqual([]);
  });
});

describe("first steps: what the person has", () => {
  it("takes several kinds at once, in the order of the list, each with a step of its own", () => {
    let draft = toggleClass(createDraft(), "crypto");
    draft = toggleClass(draft, "fixed");
    draft = toggleClass(draft, "stock");
    expect(draft.classes).toEqual(["fixed", "stock", "crypto"]);
    expect(stepsOf(draft, null)).toEqual(["intro", "place", "classes", "fixed", "stock", "crypto", "review"]);
    expect(remainingAfter("fixed", stepsOf(draft, null))).toBe(3);
    expect(remainingAfter("crypto", stepsOf(draft, null))).toBe(1);
  });

  it("drops a kind when it is unchecked", () => {
    const draft = toggleClass(toggleClass(createDraft(), "fii"), "fii");
    expect(draft.classes).toEqual([]);
  });

  it("only following leaves every kind, and a kind leaves only following", () => {
    const watching = toggleWatchOnly(toggleClass(createDraft(), "stock"));
    expect(watching.classes).toEqual([]);
    expect(watching.watchOnly).toBe(true);
    expect(stepsOf(watching, null)).toEqual(["intro", "place", "classes", "review"]);
    expect(toggleClass(watching, "etf").watchOnly).toBe(false);
  });

  it("needs a kind or only following to go on", () => {
    const setup = createSetup([], [], TODAY);
    expect(isStepValid("classes", createDraft(), setup, null)).toBe(false);
    expect(isStepValid("classes", toggleWatchOnly(createDraft()), setup, null)).toBe(true);
  });

  it("lets a kind be skipped with nothing added", () => {
    const setup = createSetup([], [], TODAY);
    const draft = toggleClass(createDraft(), "stock");
    expect(isStepValid("stock", draft, setup, null)).toBe(true);
    expect(isStepValid("review", draft, setup, null)).toBe(true);
  });

  it("keeps what was added to a kind that is unchecked, but does not save it", () => {
    let draft = toggleClass(createDraft(), "stock");
    const entry = newEntry("stock", TODAY, null, { asset: petr4, quantity: 10, price: 32.1 });
    draft = saveEntry(draft, entry);
    expect(activeEntries(draft)).toHaveLength(1);
    draft = toggleClass(draft, "stock");
    expect(draft.entries).toHaveLength(1);
    expect(activeEntries(draft)).toHaveLength(0);
    expect(activeEntries(toggleClass(draft, "stock"))).toHaveLength(1);
  });

  it("edits an entry in place and removes it by its key", () => {
    const entry = newEntry("stock", TODAY, null, { asset: petr4, quantity: 10, price: 32.1 });
    let draft = saveEntry(toggleClass(createDraft(), "stock"), entry);
    draft = saveEntry(draft, { ...entry, quantity: 20 });
    expect(draft.entries).toHaveLength(1);
    expect(draft.entries[0].quantity).toBe(20);
    expect(removeEntry(draft, entry.key).entries).toEqual([]);
  });

  it("counts the money as invested before the app in a new account, and as already there in one of the app", () => {
    expect(moneySideOf(createDraft())).toEqual({ type: "before" });
    expect(moneySideOf({ ...createDraft(), place: "existing", existingId: "1" })).toEqual({ type: "here" });
  });
});

describe("one investment being typed", () => {
  it("totals quantity times the price of one, coins with fractions", () => {
    const stock = newEntry("stock", TODAY, null, { asset: petr4, quantity: 10, price: 32.1 });
    expect(entryTotal(stock)).toBe(32_100);
    expect(entryReady(stock, TODAY)).toBe(true);
    expect(entryMove(stock, { type: "before" })).toEqual({ kind: "buy", date: TODAY, quantity: 10, amount_cents: 32_100, side: { type: "before" } });
    expect(entryInput(stock, "10")).toMatchObject({ account_id: "10", class: "stock", symbol: "PETR4", name: "Petrobras PN", product: null, terms: null });
    const coin = newEntry("crypto", TODAY, null, { asset: { ...petr4, symbol: "SHIB", name: "Shiba Inu", class: "crypto" }, quantity: 10_000_000, price: 0.00012 });
    expect(entryTotal(coin)).toBe(120_000);
  });

  it("is not ready without the asset, the quantity or a price", () => {
    expect(entryReady(newEntry("stock", TODAY, null, { quantity: 10, price: 32 }), TODAY)).toBe(false);
    expect(entryReady(newEntry("stock", TODAY, null, { asset: petr4, price: 32 }), TODAY)).toBe(false);
    expect(entryReady(newEntry("stock", TODAY, null, { asset: petr4, quantity: 3 }), TODAY)).toBe(false);
  });

  it("refuses a date in the future, before 1995, or after the maturity", () => {
    const fixed = newEntry("fixed", TODAY, null, { amount: 100_000 });
    expect(dateProblem({ ...fixed, date: "2026-12-15" }, TODAY)).toBe("Escolha uma data até hoje.");
    expect(dateProblem({ ...fixed, date: "1990-01-01" }, TODAY)).toBe("Escolha uma data a partir de 1995.");
    expect(dateProblem({ ...fixed, date: "2026-06-01", maturity: "2026-01-01" }, TODAY)).toBe("O vencimento precisa ser depois dessa data.");
    expect(entryReady({ ...fixed, date: "2026-06-01", maturity: "2026-01-01" }, TODAY)).toBe(false);
  });

  it("names fixed income from the product and the bank until the person types a name", () => {
    let entry = newEntry("fixed", TODAY, "Nubank");
    expect(entry.name).toBe("CDB Nubank");
    entry = patchEntry(entry, { product: "treasury" }, "Nubank");
    expect(entry.name).toBe("Tesouro Selic");
    expect(entry.index).toBe("selic");
    entry = patchEntry(entry, { name: "Meu Tesouro", named: true }, "Nubank");
    entry = patchEntry(entry, { index: "ipca" }, "Nubank");
    expect(entry.name).toBe("Meu Tesouro");
  });

  it("fixes the index of the poupança and drops its end", () => {
    const entry = patchEntry(newEntry("fixed", TODAY, null, { maturity: "2028-01-01", amount: 5_000 }), { product: "savings" }, null);
    expect(entry.index).toBe("savings");
    expect(entry.maturity).toBe("");
    expect(entryReady(entry, TODAY)).toBe(true);
    expect(entryInput(entry, "10").terms).toEqual({ index: "savings", rate: 0, maturity: null });
  });

  it("names the treasury bonds by their index", () => {
    expect(fixedName("treasury", "ipca", "XP")).toBe("Tesouro IPCA+");
    expect(fixedName("box", "cdi", "Itaú")).toBe("Caixinha Itaú");
    expect(fixedName("cdb", "cdi", null)).toBe("CDB");
  });
});

describe("where the money of a new investment comes from", () => {
  const base = { today: TODAY, total: 50_000, accounts: [everyday, account("10", { name: "XP", include_in_total: 0 })], accountId: "10" };

  it("counts an older date as invested before the app", () => {
    expect(suggestedSide({ ...base, date: "2025-03-01", spare: 0 })).toEqual({ type: "before" });
  });

  it("uses the money the account already has when it is enough", () => {
    expect(suggestedSide({ ...base, date: TODAY, spare: 80_000 })).toEqual({ type: "here" });
  });

  it("takes today's money from the everyday account", () => {
    expect(suggestedSide({ ...base, date: TODAY, spare: 10_000 })).toEqual({ type: "account", id: "1" });
    expect(suggestedSide({ ...base, accounts: [], date: TODAY, spare: 0 })).toEqual({ type: "before" });
  });
});
