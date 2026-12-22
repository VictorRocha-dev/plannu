// @ts-nocheck -- legacy SQLite layer (numeric ids), deleted in the next step of the migration to the Spring API.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PART_COLORS, type BudgetPlace } from "@/domain/budget";
import { budgetTransactions, deleteBudget, lastPlaces, readBudget, readBudgetMonth, saveBudget, saveBudgetMonth, usualIncome, type BudgetInput } from "@/server/budget";
import { adjustBalance, bulkTransactions, createTransaction, payInvoice, saveAccount, saveCard, saveCategory, updateTransaction, type TransactionInput } from "@/server/mutations";
import { moveReserve, saveReserve, type MoveInput } from "@/server/reserve";
import { createDb, migrate, MIGRATIONS, sql, type Q } from "@/server/sql";
import { duplicateTransaction } from "@/server/transactions-repo";

/** A Monday. */
const TODAY = "2026-12-14";
const MONTH = "2026-12";

const reais = (value: number) => Math.round(value * 100);

let q: Q;
let checking: number;
let savings: number;
let vault: number;
let card: number;
let food: number;
let gifts: number;
let salary: number;

type PartInput = BudgetInput["parts"][number];

const part = (name: string, value: number, extra: Partial<PartInput> = {}): PartInput => ({ id: null, name, icon: "home", color: PART_COLORS[0], kind: "spending", amount_cents: reais(value), ...extra });

/** R$ 8.800 in three parts, which leaves R$ 2.000 in "Livre". */
const input = (extra: Partial<BudgetInput> = {}): BudgetInput => ({
  total_cents: reais(8800),
  parts: [part("Contas fixas", 4000), part("Dia a dia", 2000, { icon: "cart", color: PART_COLORS[1] }), part("Guardar", 800, { icon: "piggy", color: PART_COLORS[3], kind: "saving" })],
  ...extra,
});

/** Also what the edit screen sends back when nothing was touched. */
const saved = async () => (await readBudget(q))!;

/** Saves the budget of `input` and returns the ids of its parts. */
const start = async (today = TODAY) => {
  await saveBudget(q, input(), today);
  const [fixed, daily, saving] = (await saved()).parts.map((p) => p.id);
  return { fixed, daily, saving };
};

const read = async (month = MONTH) => (await readBudgetMonth(q, month))!;
const used = async (month = MONTH) => {
  const { parts, free, unplaced_cents } = await read(month);
  return { parts: parts.map((p) => p.used_cents), free: free.used_cents, unplaced: unplaced_cents };
};
const limits = async (month: string) => {
  const { total_cents, parts, adjusted } = await read(month);
  return { total: total_cents, limits: parts.map((p) => p.limit_cents), adjusted };
};

const expense = (value: number, budget?: BudgetPlace, date = "2026-12-05", extra: Partial<TransactionInput> = {}) =>
  createTransaction(q, { kind: "expense", description: "Compra", amount_cents: reais(value), date, paid: true, origin: { type: "account", id: checking }, category_id: food, budget, ...extra });
const income = (value: number, date: string, extra: Partial<TransactionInput> = {}) =>
  createTransaction(q, { kind: "income", description: "Salário", amount_cents: reais(value), date, paid: true, origin: { type: "account", id: checking }, category_id: salary, ...extra });
const transfer = (from: number, to: number, value: number, date = "2026-12-05", extra: Partial<TransactionInput> = {}) =>
  createTransaction(q, { kind: "transfer", description: "Guardar", amount_cents: reais(value), date, paid: true, origin: { type: "account", id: from }, to_account_id: to, category_id: null, ...extra });
/** R$ 100 on the card in November, December and January. */
const installments = (budget?: BudgetPlace) => expense(300, budget, "2026-11-20", { origin: { type: "card", id: card }, repeat: { mode: "installment", count: 3, periodicity: "monthly" } });

const openReserve = (account_ids = [savings]) =>
  saveReserve(q, { target_cents: reais(25000), extra_cents: 0, account_ids, yield_kind: "none", cdi_share: 0, cdi_rate: 0, fixed_rate: 0, plan_mode: "monthly", monthly_cents: 0, target_month: null, milestones: null }, TODAY);
const move = (extra: Partial<MoveInput>) => moveReserve(q, { kind: "deposit", amount_cents: reais(100), account_id: savings, other_account_id: checking, date: "2026-12-06", ...extra }, TODAY);

/** Stored place of every lançamento, in the order they were created. */
const places = async () =>
  (await q.all<{ budget_rule: string | null; budget_part_id: number | null }>("SELECT budget_rule, budget_part_id FROM transactions ORDER BY id")).map((r) => [r.budget_rule, r.budget_part_id]);
const inPart = (id: number) => ["part", id];
const FREE = ["free", null];
const NOWHERE = [null, null];

/** Everything a rejected write could change. */
const snapshot = () => Promise.all(["budget", "budget_parts", "budget_months", "budget_month_parts", "transactions"].map((table) => q.all(`SELECT * FROM ${table} ORDER BY 1, 2`)));

beforeEach(async () => {
  // The occurrences of a series are paid or not by the clock.
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${TODAY}T15:00:00Z`) });
  const db = createDb(":memory:");
  await migrate(db);
  q = sql(db);
  checking = await saveAccount(q, { name: "Corrente" });
  savings = await saveAccount(q, { name: "Poupança" });
  vault = await saveAccount(q, { name: "Cofre" });
  card = await saveCard(q, { name: "Crédito", limit_cents: reais(5000), closing_day: 4, due_day: 10, payment_account_id: checking });
  const category = (name: string, kind: "expense" | "income" = "expense") => saveCategory(q, { name, kind, color: "129e3f", icon: "home" });
  food = await category("Alimentação");
  gifts = await category("Presentes");
  salary = await category("Salário", "income");
});

afterEach(() => {
  vi.useRealTimers();
});

describe("migration from version 7", () => {
  it("keeps the budget, its months and the lançamentos, and clears the ones left out", async () => {
    const database = createDb(":memory:");
    await database.execute("CREATE TABLE schema_version (version INTEGER NOT NULL)");
    for (const step of MIGRATIONS.slice(0, 7)) await database.executeMultiple(step);
    await database.executeMultiple(`
      INSERT INTO schema_version (version) VALUES (7);
      INSERT INTO accounts (id, name) VALUES (1, 'Itau');
      INSERT INTO categories (id, name, kind) VALUES (50, 'Mercado', 'expense');
      INSERT INTO budget (id, income_cents, since) VALUES (1, 880000, '2026-11');
      INSERT INTO budget_parts (id, name, icon, kind, amount_cents, position) VALUES (1, 'Dia a dia', 'cart', 'spending', 200000, 1), (2, 'Guardar', 'piggy', 'saving', 80000, 0);
      INSERT INTO budget_categories (category_id, part_id) VALUES (50, 1);
      INSERT INTO budget_months (month, income_cents) VALUES ('2026-11', 950000);
      INSERT INTO budget_month_parts (month, part_id, amount_cents) VALUES ('2026-11', 1, 300000), ('2026-11', 2, 0);
      INSERT INTO transactions (type, description, amount_cents, date, purchase_date, account_id, category_id, budget_rule, budget_part_id) VALUES
        ('expense', 'In a part', -1000, '2026-12-05', '2026-12-05', 1, 50, 'part', 1),
        ('expense', 'In Livre', -2000, '2026-12-05', '2026-12-05', 1, 50, 'free', NULL),
        ('expense', 'Left out', -4000, '2026-12-05', '2026-12-05', 1, 50, 'out', NULL),
        ('expense', 'By its category', -8000, '2026-12-05', '2026-12-05', 1, 50, NULL, NULL);`);
    q = sql(database);
    const before = await q.all("SELECT * FROM transactions ORDER BY id");

    await migrate(database);

    expect(await q.all("SELECT * FROM transactions ORDER BY id")).toEqual(before.map((row) => ({ ...row, budget_rule: row.budget_rule === "out" ? null : row.budget_rule, investment_move_id: null, investment_kind: null, import_batch_id: null, import_key: null })));
    expect(await saved()).toEqual({
      total_cents: 880000,
      parts: [
        { id: 2, name: "Guardar", icon: "piggy", color: PART_COLORS[0], kind: "saving", amount_cents: 80000 },
        { id: 1, name: "Dia a dia", icon: "cart", color: PART_COLORS[1], kind: "spending", amount_cents: 200000 },
      ],
    });
    expect(await limits("2026-11")).toEqual({ total: 950000, limits: [0, 300000], adjusted: true });
    expect(await used()).toEqual({ parts: [0, 1000], free: 2000, unplaced: 12000 });

    // And it can still be edited.
    await saveBudget(q, { ...(await saved()), total_cents: 900000 }, TODAY);
    expect((await saved()).total_cents).toBe(900000);
  });
});

describe("saveBudget", () => {
  it("is null before it is created", async () => {
    expect(await readBudget(q)).toBeNull();
    expect(await readBudgetMonth(q, MONTH)).toBeNull();
    expect(await budgetTransactions(q, MONTH, null)).toEqual([]);
  });

  it("creates the parts in order, with trimmed names", async () => {
    const plan = input();
    await saveBudget(q, { ...plan, parts: plan.parts.map((p) => ({ ...p, name: ` ${p.name} ` })) }, TODAY);
    expect(await saved()).toEqual({ total_cents: plan.total_cents, parts: plan.parts.map((p) => ({ ...p, id: expect.any(Number) })) });
  });

  it("keeps the ids of the parts on an edit, also in another order", async () => {
    const { fixed, daily, saving } = await start();
    const [a, b, c] = (await saved()).parts;
    await saveBudget(q, { total_cents: reais(9000), parts: [b, { ...a, name: "Casa" }, part("Lazer", 500), c] }, TODAY);
    const after = await saved();
    expect(after.total_cents).toBe(reais(9000));
    expect(after.parts.map((p) => [p.id, p.name])).toEqual([
      [daily, "Dia a dia"],
      [fixed, "Casa"],
      [expect.any(Number), "Lazer"],
      [saving, "Guardar"],
    ]);
    expect([fixed, daily, saving]).not.toContain(after.parts[2].id);
  });

  it("leaves in no part the expenses of a removed part", async () => {
    const { fixed, daily } = await start();
    await expense(100, daily);
    await expense(50, fixed);
    await expense(30, "free");

    const plan = await saved();
    await saveBudget(q, { ...plan, parts: plan.parts.filter((p) => p.id !== daily) }, TODAY);

    expect(await places()).toEqual([NOWHERE, inPart(fixed), FREE]);
    expect(await used()).toEqual({ parts: [reais(50), 0], free: reais(30), unplaced: reais(100) });
  });

  it("accepts twelve parts that take the whole total", async () => {
    const parts = Array.from({ length: 12 }, (_, i) => part(`Parte ${i + 1}`, 100));
    await saveBudget(q, { total_cents: reais(1200), parts }, TODAY);
    expect((await saved()).parts.map((p) => p.name)).toEqual(parts.map((p) => p.name));
    expect((await read()).free.limit_cents).toBe(0);
  });

  it.each<[string, Partial<BudgetInput>, string]>([
    ["no total", { total_cents: 0 }, "Informe o valor que você quer organizar"],
    ["a fraction of a cent", { total_cents: 10.5 }, "Informe o valor que você quer organizar"],
    ["no parts", { parts: [] }, "Crie pelo menos uma parte"],
    ["parts above the total by one cent", { total_cents: reais(6800) - 1 }, "As partes somam mais do que o valor do mês"],
    ["a part with no amount", { parts: [part("Casa", 100), part("Lazer", 0)] }, "Informe o valor de cada parte"],
    ["a negative amount", { parts: [part("Casa", -1)] }, "Informe o valor de cada parte"],
    ["an amount that is not a number", { parts: [part("Casa", NaN)] }, "Informe o valor de cada parte"],
    ["a blank name", { parts: [part("  ", 100)] }, "Dê um nome para cada parte"],
    ["a long name", { parts: [part("a".repeat(31), 100)] }, "Use nomes de até 30 letras"],
    ["the same name twice", { parts: [part("Casa", 100), part(" casa ", 100)] }, "Duas partes estão com o mesmo nome"],
    ["the name of Livre", { parts: [part(" LIVRE ", 100)] }, "já é o nome do que sobra"],
    ["a color that is not in the list", { parts: [part("Casa", 100, { color: "ffffff" })] }, "Cor inválida"],
    ["two saving parts", { parts: [part("Guardar", 100, { kind: "saving" }), part("Investir", 100, { kind: "saving" })] }, "Só uma parte pode ser para guardar"],
    ["an unknown kind", { parts: [part("Casa", 100, { kind: "loan" as never })] }, "Parte inválida"],
    ["an unknown part", { parts: [part("Casa", 100, { id: 999 })] }, "Parte não encontrada"],
  ])("rejects %s and changes nothing", async (_, change, message) => {
    await expect(saveBudget(q, input(change), TODAY)).rejects.toThrow(message);
    expect(await readBudget(q)).toBeNull();

    await start("2026-10-05");
    const before = await snapshot();
    await expect(saveBudget(q, input(change), TODAY)).rejects.toThrow(message);
    expect(await snapshot()).toEqual(before);
  });
});

describe("months of an edited budget", () => {
  const OLD = { total: reais(8800), limits: [4000, 2000, 800].map(reais) };
  const NEW = { total: reais(10000), limits: [4500, 2000, 1000].map(reais) };

  const withNewAmounts = async (): Promise<BudgetInput> => {
    const plan = await saved();
    return { total_cents: NEW.total, parts: plan.parts.map((p, i) => ({ ...p, amount_cents: NEW.limits[i] })) };
  };

  it("keeps the old values in the past months and follows the new plan from this one on", async () => {
    await start("2026-10-05");
    await saveBudget(q, await withNewAmounts(), TODAY);
    expect(await limits("2026-10")).toEqual({ ...OLD, adjusted: true });
    expect(await limits("2026-11")).toEqual({ ...OLD, adjusted: true });
    expect(await limits("2026-12")).toEqual({ ...NEW, adjusted: false });
    expect(await limits("2027-01")).toEqual({ ...NEW, adjusted: false });
  });

  it("keeps in each past month the plan it had, after two edits", async () => {
    await start("2026-10-05");
    await saveBudget(q, await withNewAmounts(), "2026-11-10");
    await saveBudget(q, { ...(await saved()), total_cents: reais(12000) }, TODAY);
    expect(await limits("2026-10")).toMatchObject(OLD);
    expect(await limits("2026-11")).toMatchObject(NEW);
    expect(await limits("2026-12")).toMatchObject({ ...NEW, total: reais(12000) });
  });

  it("keeps the own values of a past month and drops the ones of this month and the next", async () => {
    const { fixed } = await start("2026-10-05");
    for (const month of ["2026-11", "2026-12", "2027-01"]) await saveBudgetMonth(q, month, { total_cents: reais(9500), amounts: { [fixed]: reais(5000) } });
    await saveBudget(q, await withNewAmounts(), TODAY);
    expect(await limits("2026-11")).toEqual({ total: reais(9500), limits: [5000, 2000, 800].map(reais), adjusted: true });
    expect(await limits("2026-12")).toEqual({ ...NEW, adjusted: false });
    expect(await limits("2027-01")).toEqual({ ...NEW, adjusted: false });
  });

  it("changes no month when only names, icons or colors change", async () => {
    const { fixed } = await start("2026-10-05");
    await saveBudgetMonth(q, MONTH, { total_cents: reais(9500), amounts: { [fixed]: reais(5000) } });
    const plan = await saved();
    await saveBudget(q, { ...plan, parts: plan.parts.map((p) => ({ ...p, name: `${p.name} 2`, icon: "car", color: PART_COLORS[6] })) }, TODAY);
    expect((await read()).parts[0]).toMatchObject({ name: "Contas fixas 2", icon: "car", color: PART_COLORS[6] });
    expect(await limits(MONTH)).toEqual({ total: reais(9500), limits: [5000, 2000, 800].map(reais), adjusted: true });
    expect(await limits("2026-11")).toEqual({ ...OLD, adjusted: false });
  });

  it("does not take from the past months the amount of a part created later", async () => {
    await start("2026-10-05");
    const plan = await saved();
    await saveBudget(q, { total_cents: reais(12000), parts: [...plan.parts, part("Viagem", 3000)] }, TODAY);
    expect((await read()).free.limit_cents).toBe(reais(2200));
    const november = await read("2026-11");
    expect(november.total_cents).toBe(reais(8800));
    // 8.800 - 6.800, as it was when the month closed.
    expect(november.free.limit_cents).toBe(reais(2000));
  });
});

describe("place of a new lançamento", () => {
  it("is stored in a single expense", async () => {
    const { daily } = await start();
    await expense(10, daily);
    await expense(20, "free");
    await expense(40, null);
    await expense(80);
    expect(await places()).toEqual([inPart(daily), FREE, NOWHERE, NOWHERE]);
    expect(await used()).toEqual({ parts: [0, reais(10), 0], free: reais(20), unplaced: reais(120) });
  });

  it("is stored in every installment", async () => {
    const { fixed } = await start();
    await installments(fixed);
    expect(await places()).toEqual([inPart(fixed), inPart(fixed), inPart(fixed)]);
  });

  it("is stored in every occurrence of a fixed expense", async () => {
    const { fixed } = await start();
    const ids = await expense(100, fixed, "2026-12-05", { repeat: { mode: "fixed", periodicity: "monthly" } });
    expect(ids.length).toBeGreaterThan(1);
    expect(await places()).toEqual(ids.map(() => inPart(fixed)));
  });

  it("is ignored in an income and in a transfer", async () => {
    const { fixed } = await start();
    await income(5000, "2026-12-05", { budget: fixed });
    await transfer(checking, savings, 10, "2026-12-05", { budget: "free" });
    expect(await places()).toEqual([NOWHERE, NOWHERE]);
  });

  it("is refused when the part does not exist, and nothing is created", async () => {
    await start();
    await expect(installments(999)).rejects.toThrow("Parte do orçamento não encontrada");
    expect(await places()).toEqual([]);
  });
});

describe("place of an edited lançamento", () => {
  it("changes in one installment only", async () => {
    const { fixed, daily } = await start();
    const [, second] = await installments(daily);
    await updateTransaction(q, second, { budget: fixed }, "one");
    expect(await places()).toEqual([inPart(daily), inPart(fixed), inPart(daily)]);
  });

  it("changes in an installment and the next ones, and goes back to no part", async () => {
    const { daily } = await start();
    const [, second] = await installments(daily);
    await updateTransaction(q, second, { budget: "free" }, "future");
    expect(await places()).toEqual([inPart(daily), FREE, FREE]);
    await updateTransaction(q, second, { budget: null }, "future");
    expect(await places()).toEqual([inPart(daily), NOWHERE, NOWHERE]);
  });

  it("changes in the whole series", async () => {
    const { fixed, daily } = await start();
    const [, second] = await installments(daily);
    await updateTransaction(q, second, { budget: fixed }, "all");
    expect(await places()).toEqual([inPart(fixed), inPart(fixed), inPart(fixed)]);
  });

  it("stays when the edit does not mention it", async () => {
    const { daily } = await start();
    const [id] = await expense(10, daily);
    await updateTransaction(q, id, { description: "Mercado", category_id: gifts });
    expect(await places()).toEqual([inPart(daily)]);
  });

  it("is ignored in an income and in a transfer", async () => {
    const { fixed } = await start();
    const [received] = await income(5000, "2026-12-05");
    const [moved] = await transfer(checking, savings, 10);
    for (const id of [received, moved]) await updateTransaction(q, id, { budget: fixed });
    expect(await places()).toEqual([NOWHERE, NOWHERE]);
  });

  it("is refused when the part does not exist, and nothing changes", async () => {
    const { daily } = await start();
    const [first] = await installments(daily);
    const before = await snapshot();
    await expect(updateTransaction(q, first, { description: "Outra", budget: 999 }, "all")).rejects.toThrow("Parte do orçamento não encontrada");
    expect(await snapshot()).toEqual(before);
  });
});

describe("place of selected and copied lançamentos", () => {
  it("changes only the selected expenses", async () => {
    const { fixed, daily } = await start();
    const [first] = await expense(10);
    const [second] = await expense(20, "free");
    const [received] = await income(5000, "2026-12-05");
    const [moved] = await transfer(checking, savings, 10);
    await expense(30, daily);
    const selected = [first, second, received, moved];

    await bulkTransactions(q, selected, { budget: fixed });
    expect(await places()).toEqual([inPart(fixed), inPart(fixed), NOWHERE, NOWHERE, inPart(daily)]);
    await bulkTransactions(q, selected, { budget: null });
    expect(await places()).toEqual([NOWHERE, NOWHERE, NOWHERE, NOWHERE, inPart(daily)]);
  });

  it("refuses an unknown part for the selected ones and changes nothing", async () => {
    await start();
    const [id] = await expense(10, "free");
    await expect(bulkTransactions(q, [id], { budget: 999 })).rejects.toThrow("Parte do orçamento não encontrada");
    expect(await places()).toEqual([FREE]);
  });

  it("goes along with a copy", async () => {
    const { daily } = await start();
    const [placed] = await expense(10, daily);
    const [free] = await expense(20, "free");
    await duplicateTransaction(q, placed);
    await duplicateTransaction(q, free);
    expect(await places()).toEqual([inPart(daily), FREE, inPart(daily), FREE]);
  });
});

describe("readBudgetMonth", () => {
  it("counts each installment of a card purchase in its own month", async () => {
    const { daily } = await start();
    await installments(daily);
    expect((await used("2026-10")).parts).toEqual([0, 0, 0]);
    for (const month of ["2026-11", "2026-12", "2027-01"]) expect((await used(month)).parts).toEqual([0, reais(100), 0]);
    expect((await used("2027-02")).parts).toEqual([0, 0, 0]);
  });

  it("counts a card purchase in the month it was made, not in the one of its bill", async () => {
    const { daily } = await start();
    const [id] = await expense(150, daily, "2026-12-10", { origin: { type: "card", id: card } });
    expect(await q.get("SELECT invoice_month FROM transactions WHERE id = ?", [id])).toEqual({ invoice_month: "2027-01" });
    expect((await used("2026-12")).parts).toEqual([0, reais(150), 0]);
    expect((await used("2027-01")).parts).toEqual([0, 0, 0]);
  });

  it("goes from the first to the last day of the month", async () => {
    const { daily } = await start();
    await expense(1, daily, "2026-11-30");
    await expense(10, daily, "2026-12-01");
    await expense(20, daily, "2026-12-31");
    await expense(2, daily, "2027-01-01");
    expect((await used()).parts).toEqual([0, reais(30), 0]);
  });

  it("does not take as spending a bill payment, a transfer, an adjustment or a withdrawal of the reserve", async () => {
    await start();
    await adjustBalance(q, { account_id: savings, target_cents: reais(5000), date: "2026-11-01" });
    await adjustBalance(q, { account_id: checking, target_cents: reais(5000), date: "2026-11-01" });
    await openReserve();
    await payInvoice(q, { card_id: card, month: MONTH, account_id: checking, amount_cents: reais(700), date: "2026-12-10" });
    await transfer(checking, vault, 300);
    await adjustBalance(q, { account_id: checking, target_cents: reais(100), date: "2026-12-11" });
    await move({ kind: "withdrawal", amount_cents: reais(900), other_account_id: null, reason: "car" });
    await move({ kind: "withdrawal", amount_cents: reais(200) });

    expect(await used()).toEqual({ parts: [0, 0, 0], free: 0, unplaced: 0 });
    expect((await read()).available_cents).toBe(reais(8000));
    expect(await budgetTransactions(q, MONTH, null)).toEqual([]);
  });

  it("counts a bill not paid yet and marks it as pending", async () => {
    const { fixed } = await start();
    await expense(1500, fixed, "2026-12-20", { paid: false });
    await expense(200, fixed);
    await expense(80, "free", "2026-12-28", { paid: false });
    const month = await read();
    expect(month.parts[0]).toMatchObject({ used_cents: reais(1700), pending_cents: reais(1500), left_cents: reais(2300) });
    expect(month.free).toMatchObject({ used_cents: reais(80), pending_cents: reais(80) });
  });

  it("fills the saving part with the deposits of the reserve and the expenses placed in it", async () => {
    const { saving } = await start();
    await openReserve();
    await transfer(checking, savings, 200);
    await move({ amount_cents: reais(100) });
    await move({ amount_cents: reais(50), other_account_id: null });
    await expense(30, saving);
    const month = await read();
    expect(month.parts[2]).toMatchObject({ used_cents: reais(380), left_cents: reais(420), over_cents: 0 });
    expect(month.available_cents).toBe(reais(8000));
  });

  it("does not count as saved a move between two accounts of the reserve, nor one not paid yet", async () => {
    await start();
    await openReserve([savings, vault]);
    await transfer(savings, vault, 500);
    await transfer(checking, savings, 70, "2026-12-20", { paid: false });
    await transfer(checking, savings, 60, "2026-11-30");
    expect((await used()).parts).toEqual([0, 0, 0]);
    expect((await used("2026-11")).parts).toEqual([0, 0, reais(60)]);
  });
});

describe("budgetTransactions", () => {
  it("adds up to what each part, Livre and no part show", async () => {
    const { fixed, daily, saving } = await start();
    await openReserve();
    await expense(1000, fixed);
    await expense(2100, daily, "2026-12-08", { origin: { type: "card", id: card } });
    await expense(25, daily);
    await expense(60, saving);
    await expense(35, "free");
    await expense(45, "free", "2026-12-09", { paid: false });
    await expense(500, null);
    await transfer(checking, savings, 200);
    await move({ amount_cents: reais(50), other_account_id: null });
    await income(5000, "2026-12-05");
    await expense(999, daily, "2026-11-30");

    const total = async (place: BudgetPlace) => (await budgetTransactions(q, MONTH, place)).reduce((sum, t) => sum + Math.abs(t.amount_cents), 0);
    expect(await used()).toEqual({ parts: [1000, 2125, 310].map(reais), free: reais(80), unplaced: reais(500) });
    expect({ parts: [await total(fixed), await total(daily), await total(saving)], free: await total("free"), unplaced: await total(null) }).toEqual(await used());
  });

  it("lists the newest first", async () => {
    const { daily } = await start();
    const [first] = await expense(1, daily, "2026-12-03");
    const [newest] = await expense(2, daily, "2026-12-09");
    const [second] = await expense(3, daily, "2026-12-03");
    expect((await budgetTransactions(q, MONTH, daily)).map((t) => t.id)).toEqual([newest, second, first]);
  });
});

describe("lastPlaces", () => {
  it("has the place of the newest placed expense of each category, Livre included", async () => {
    const { fixed, daily } = await start();
    await expense(10, fixed);
    await expense(10, daily);
    // With no place it says nothing about the category.
    await expense(10, null);
    await expense(10, daily, "2026-12-05", { category_id: gifts });
    await expense(10, "free", "2026-12-05", { category_id: gifts });
    await expense(10, fixed, "2026-12-05", { category_id: null });
    expect(await lastPlaces(q)).toEqual({ [food]: daily, [gifts]: "free" });
  });

  it("is empty without a budget, also after it is deleted", async () => {
    await expense(10);
    expect(await lastPlaces(q)).toEqual({});
    const { daily } = await start();
    await expense(10, daily);
    await deleteBudget(q);
    expect(await lastPlaces(q)).toEqual({});
  });
});

describe("usualIncome", () => {
  it("is null for a new user and for who only has income in this month", async () => {
    expect(await usualIncome(q, TODAY)).toBeNull();
    await income(5000, "2026-12-01");
    expect(await usualIncome(q, TODAY)).toBeNull();
  });

  it("is the average of the months with income among the last six full ones, in whole R$ 100", async () => {
    await income(5080, "2026-06-01");
    await income(4000, "2026-09-05");
    await income(1500, "2026-09-20");
    await income(6000, "2026-11-30");
    // Too old, this month, not received yet and a refund on the card.
    await income(9999, "2026-05-31");
    await income(7777, "2026-12-01");
    await income(800, "2026-11-10", { paid: false });
    await income(900, "2026-11-10", { origin: { type: "card", id: card } });
    // 16.580 in three months is 5.526,66.
    expect(await usualIncome(q, TODAY)).toEqual({ cents: reais(5500), months: 3 });
  });

  it("leaves out the deposits of the reserve", async () => {
    await openReserve();
    await move({ amount_cents: reais(500), other_account_id: null, date: "2026-11-10" });
    expect(await usualIncome(q, TODAY)).toBeNull();
  });

  it("is null when the average is below R$ 100", async () => {
    await income(99, "2026-11-10");
    expect(await usualIncome(q, TODAY)).toBeNull();
  });
});

describe("saveBudgetMonth", () => {
  it("changes one month only, and goes back to the plan", async () => {
    const { fixed, saving } = await start();
    await saveBudgetMonth(q, MONTH, { total_cents: reais(9500), amounts: { [fixed]: reais(5000), [saving]: 0 } });
    expect(await limits(MONTH)).toEqual({ total: reais(9500), limits: [5000, 2000, 0].map(reais), adjusted: true });
    expect((await read()).free.limit_cents).toBe(reais(2500));
    expect(await limits("2027-01")).toEqual({ total: reais(8800), limits: [4000, 2000, 800].map(reais), adjusted: false });

    await saveBudgetMonth(q, MONTH, null);
    expect(await limits(MONTH)).toEqual({ total: reais(8800), limits: [4000, 2000, 800].map(reais), adjusted: false });
  });

  it("rejects invalid values and keeps the ones it had", async () => {
    await expect(saveBudgetMonth(q, MONTH, { total_cents: reais(100), amounts: {} })).rejects.toThrow("Crie o orçamento primeiro");
    const { fixed } = await start();
    await saveBudgetMonth(q, MONTH, { total_cents: reais(9500), amounts: {} });
    await expect(saveBudgetMonth(q, "2026-13", null)).rejects.toThrow("Mês inválido");
    await expect(saveBudgetMonth(q, MONTH, { total_cents: 0, amounts: {} })).rejects.toThrow("Informe o valor deste mês");
    await expect(saveBudgetMonth(q, MONTH, { total_cents: reais(9500), amounts: { [fixed]: -1 } })).rejects.toThrow("Informe o valor de cada parte");
    // 6.701 + 2.000 + 800 is one real above.
    await expect(saveBudgetMonth(q, MONTH, { total_cents: reais(9500), amounts: { [fixed]: reais(6701) } })).rejects.toThrow("As partes somam mais do que o valor do mês");
    expect(await limits(MONTH)).toEqual({ total: reais(9500), limits: [4000, 2000, 800].map(reais), adjusted: true });
  });
});

describe("deleteBudget", () => {
  it("keeps the lançamentos, in no part, and lets a new budget start clean", async () => {
    const { fixed } = await start("2026-10-05");
    await expense(50, fixed);
    await expense(20, "free");
    const before = await q.all("SELECT * FROM transactions ORDER BY id");
    await saveBudgetMonth(q, "2026-11", { total_cents: reais(9500), amounts: {} });

    await deleteBudget(q);

    expect(await readBudget(q)).toBeNull();
    expect(await q.all("SELECT * FROM transactions ORDER BY id")).toEqual(before.map((row) => ({ ...row, budget_rule: null, budget_part_id: null })));
    for (const table of ["budget_parts", "budget_months", "budget_month_parts"]) expect(await q.all(`SELECT * FROM ${table}`)).toEqual([]);

    await start();
    expect(await limits("2026-11")).toMatchObject({ total: reais(8800), adjusted: false });
  });
});
