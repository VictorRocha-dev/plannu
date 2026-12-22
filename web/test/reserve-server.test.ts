// @ts-nocheck -- legacy SQLite layer (numeric ids), deleted in the next step of the migration to the Spring API.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { milestonesOf, reachedMilestone } from "@/domain/reserve";
import { adjustBalance, createTransaction, deleteAccount, deleteTransaction, saveAccount, updateTransaction } from "@/server/mutations";
import { deleteReserve, markCelebrated, moveReserve, postReserveYield, readReserve, reserveHistory, reserveMovements, saveReserve, saveReserveWithAccount, type MoveInput, type NewReserveAccount, type ReserveInput } from "@/server/reserve";
import { createDb, migrate, MIGRATIONS, sql, tx, type DB, type Q } from "@/server/sql";

const mocks = vi.hoisted(() => ({ q: null as unknown }));
vi.mock("@/server/db", () => ({ getQ: async () => mocks.q }));
const { listAccounts, listTransactions, monthTotals } = await import("@/server/repo");

/** A Monday. */
const TODAY = "2026-12-14";

let db: DB;
let q: Q;
let checking: number;
let savings: number;
let vault: number;

const plan = (input: Partial<ReserveInput> = {}): ReserveInput => ({
  target_cents: 2500000,
  extra_cents: 0,
  account_ids: [savings],
  yield_kind: "cdi",
  cdi_share: 1,
  cdi_rate: 0.1365,
  fixed_rate: 0,
  plan_mode: "monthly",
  monthly_cents: 0,
  target_month: null,
  milestones: null,
  ...input,
});

const transfer = (from: number, to: number, amount_cents: number, date: string, paid = true) =>
  createTransaction(q, { kind: "transfer", description: "Guardar", amount_cents, date, paid, origin: { type: "account", id: from }, to_account_id: to, category_id: null });

const read = async (today = TODAY) => (await readReserve(q, today))!;
const current = async () => (await read()).current_cents;
const celebrated = async () => (await read()).plan.celebrated_cents;

/** Step waiting for its celebration: reached, and above the last one celebrated. */
const pendingCelebration = async () => {
  const reserve = await read();
  const reached = reachedMilestone(milestonesOf(reserve.plan, reserve.current_cents));
  return reached > reserve.plan.celebrated_cents ? reached : null;
};

/** Balances as the account pages show them, by name. */
const balances = async () => Object.fromEntries((await listAccounts()).map((a) => [a.name, a.balance_cents]));

/**
 * The real `tx`, which the actions run in. A libSQL client drops an in-memory database when a transaction starts (it opens
 * another connection), so here the transaction runs on the same one.
 */
const inTx = <T>(fn: (q: Q) => Promise<T>) => {
  const transaction = async () => {
    await db.execute("BEGIN IMMEDIATE");
    return { execute: db.execute.bind(db), commit: () => db.execute("COMMIT"), rollback: () => db.execute("ROLLBACK"), close: () => undefined };
  };
  return tx({ transaction } as unknown as DB, fn);
};

/** Everything a failed write could leave behind. */
const snapshot = async () => ({
  accounts: await q.all("SELECT * FROM accounts ORDER BY id"),
  transactions: await q.all("SELECT * FROM transactions ORDER BY id"),
  reserve: await q.all("SELECT * FROM reserve"),
  links: await q.all("SELECT * FROM reserve_accounts ORDER BY account_id"),
});

beforeEach(async () => {
  // New accounts date their opening balance with the clock.
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${TODAY}T15:00:00Z`) });
  db = createDb(":memory:");
  await migrate(db);
  q = sql(db);
  mocks.q = q;
  checking = await saveAccount(q, { name: "Corrente" });
  savings = await saveAccount(q, { name: "Poupança" });
  vault = await saveAccount(q, { name: "Cofre" });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("migration", () => {
  /** A database at the schema before `migration`. */
  const databaseBefore = async (migration: string) => {
    const old = createDb(":memory:");
    const version = MIGRATIONS.findIndex((m) => m.includes(migration));
    await old.execute("CREATE TABLE schema_version (version INTEGER NOT NULL)");
    for (const step of MIGRATIONS.slice(0, version)) await old.executeMultiple(step);
    await sql(old).run("INSERT INTO schema_version (version) VALUES (?)", [version]);
    return { old, version };
  };

  it("adds the reserve to an existing database and keeps its data", async () => {
    const { old: database } = await databaseBefore("CREATE TABLE reserve ");
    const old = sql(database);
    const account = await saveAccount(old, { name: "Itau" });

    await migrate(database);

    expect(await readReserve(old, TODAY)).toBeNull();
    await saveReserve(old, plan({ account_ids: [account] }), TODAY);
    expect((await readReserve(old, TODAY))!.accounts.map((a) => a.name)).toEqual(["Itau"]);
  });

  it.each([
    [0, "none"],
    [1, "cdi"],
    [1.1, "cdi"],
  ])("gives a reserve of schema 5 with a CDI share of %d the yield kind %s", async (share, kind) => {
    const { old, version } = await databaseBefore("ADD COLUMN yield_kind");
    expect(version).toBe(5);
    await sql(old).run("INSERT INTO reserve (id, target_cents, extra_cents, cdi_share, cdi_rate, monthly_cents, milestones, celebrated_cents, yield_since) VALUES (1, 2500000, 700, ?, 0.12, 5000, '[100000,2500000]', 100000, '2026-12-01')", [share]);

    await migrate(old);

    expect((await readReserve(sql(old), TODAY))!.plan).toEqual({
      ...plan({ account_ids: [], extra_cents: 700, cdi_rate: 0.12, monthly_cents: 5000, milestones: [100000, 2500000] }),
      yield_kind: kind,
      cdi_share: share,
      celebrated_cents: 100000,
      yield_since: "2026-12-01",
    });
  });

  it("marks the yields posted before and leaves the other rows as they were", async () => {
    const { old } = await databaseBefore("ADD COLUMN yield_kind");
    const oldQ = sql(old);
    const account = await saveAccount(oldQ, { name: "Itau" });
    const insert = (type: string, description: string, amount: number) =>
      oldQ.run("INSERT INTO transactions (type, description, amount_cents, date, purchase_date, account_id, notes) VALUES (?, ?, ?, '2026-12-01', '2026-12-01', ?, 'nota')", [type, description, amount, account]);
    await insert("adjustment", "Rendimento da reserva", 508);
    await insert("adjustment", "Ajuste de saldo", 1000);
    await insert("income", "Rendimento da reserva", 300);
    await insert("expense", "Mercado", -900);
    const before = await oldQ.all("SELECT * FROM transactions ORDER BY id");

    await migrate(old);

    const after = await oldQ.all("SELECT * FROM transactions ORDER BY id");
    expect(after).toEqual(before.map((row, i) => ({ ...row, reserve_kind: i === 0 ? "yield" : null, reserve_reason: null, budget_rule: null, budget_part_id: null, investment_move_id: null, investment_kind: null, import_batch_id: null, import_key: null })));
  });
});

describe("readReserve", () => {
  it("is null before the setup", async () => {
    expect(await readReserve(q, TODAY)).toBeNull();
  });

  it("returns the saved plan", async () => {
    await saveReserve(q, plan({ account_ids: [vault, savings, vault], plan_mode: "date", target_month: "2027-12", milestones: [900000, 300000], yield_kind: "fixed", fixed_rate: 0.09 }), TODAY);
    expect((await read()).plan).toEqual({
      target_cents: 2500000,
      extra_cents: 0,
      account_ids: [savings, vault],
      yield_kind: "fixed",
      cdi_share: 1,
      cdi_rate: 0.1365,
      fixed_rate: 0.09,
      plan_mode: "date",
      monthly_cents: 0,
      target_month: "2027-12",
      milestones: [300000, 900000, 2500000],
      celebrated_cents: 0,
      yield_since: TODAY,
    });
  });

  it("adds the linked balances and the extra amount", async () => {
    await adjustBalance(q, { account_id: checking, target_cents: 777700, date: "2026-12-01" });
    await adjustBalance(q, { account_id: savings, target_cents: 100000, date: "2026-12-01" });
    await adjustBalance(q, { account_id: vault, target_cents: 20000, date: "2026-12-01" });
    await saveReserve(q, plan({ account_ids: [savings, vault], extra_cents: 3000 }), TODAY);
    const reserve = await read();
    expect(reserve.accounts.map((a) => [a.name, a.balance_cents])).toEqual([
      ["Poupança", 100000],
      ["Cofre", 20000],
    ]);
    expect(reserve.current_cents).toBe(123000);
  });

  it("is only the extra amount when no account is linked", async () => {
    await saveReserve(q, plan({ account_ids: [], extra_cents: 5000 }), TODAY);
    expect(await read()).toMatchObject({ current_cents: 5000, accounts: [], pending_yield_cents: 0 });
  });

  it("follows transfers in and out", async () => {
    await saveReserve(q, plan(), TODAY);
    await transfer(checking, savings, 50000, TODAY);
    expect(await current()).toBe(50000);
    await transfer(savings, checking, 20000, TODAY);
    expect(await current()).toBe(30000);
  });

  it("does not change with a transfer between two linked accounts", async () => {
    await adjustBalance(q, { account_id: savings, target_cents: 100000, date: "2026-12-01" });
    await saveReserve(q, plan({ account_ids: [savings, vault] }), TODAY);
    await transfer(savings, vault, 40000, TODAY);
    const reserve = await read();
    expect(reserve.current_cents).toBe(100000);
    expect(reserve.accounts.map((a) => a.balance_cents)).toEqual([60000, 40000]);
  });

  it("ignores what was not paid yet", async () => {
    await saveReserve(q, plan(), TODAY);
    await transfer(checking, savings, 50000, TODAY, false);
    expect(await current()).toBe(0);
    expect(await reserveMovements(q)).toEqual([]);
  });

  it("counts the linked accounts inside and outside the Saldo Geral", async () => {
    const hidden = await saveAccount(q, { name: "Fora do total", include_in_total: false });
    await adjustBalance(q, { account_id: savings, target_cents: 100000, date: "2026-12-01" });
    await adjustBalance(q, { account_id: hidden, target_cents: 70000, date: "2026-12-01" });
    await saveReserve(q, plan({ account_ids: [savings, hidden], extra_cents: 5000 }), TODAY);
    expect(await read()).toMatchObject({ current_cents: 175000 });
  });
});

describe("reserveMovements", () => {
  it("lists money in and out, newest first, with the balance after each one", async () => {
    await saveReserve(q, plan({ account_ids: [savings, vault] }), TODAY);
    // Created out of order on purpose.
    await transfer(savings, checking, 30000, "2026-12-10");
    await transfer(checking, savings, 100000, "2026-12-02");
    await transfer(savings, vault, 10000, "2026-12-05");
    await createTransaction(q, { kind: "income", description: "Bônus", amount_cents: 5000, date: "2026-12-12", paid: true, origin: { type: "account", id: vault }, category_id: null });
    await createTransaction(q, { kind: "expense", description: "Mercado", amount_cents: 9900, date: "2026-12-11", paid: true, origin: { type: "account", id: checking }, category_id: null });

    const rows = await reserveMovements(q);
    expect(rows.map((r) => [r.date, r.cents, r.balance_cents])).toEqual([
      ["2026-12-12", 5000, 75000],
      ["2026-12-10", -30000, 70000],
      ["2026-12-02", 100000, 100000],
    ]);
  });

  it("keeps the right balance when the list is limited", async () => {
    await saveReserve(q, plan(), TODAY);
    await transfer(checking, savings, 10000, "2026-12-01");
    await transfer(checking, savings, 20000, "2026-12-01");
    const rows = await reserveMovements(q, 1);
    expect(rows.map((r) => [r.cents, r.balance_cents])).toEqual([[20000, 30000]]);
  });
});

describe("reserveHistory", () => {
  it("is empty before the reserve is set up", async () => {
    expect(await reserveHistory(q, TODAY)).toEqual([]);
  });

  it("carries the balance from month to month and ends on the amount of the page", async () => {
    await saveReserve(q, plan({ extra_cents: 10000 }), TODAY);
    await q.run("UPDATE reserve SET created_at = '2026-11-20 12:00:00'");
    const before = await current();
    await transfer(checking, savings, 30000, "2026-10-05");
    await transfer(savings, checking, 5000, "2026-12-02");
    await transfer(checking, savings, 99900, "2026-12-03", false);
    const history = await reserveHistory(q, TODAY, 4);
    expect(history.map((h) => h.month)).toEqual(["2026-09", "2026-10", "2026-11", "2026-12"]);
    const [september, october, november, december] = history.map((h) => h.balance_cents);
    // The 100 outside the app count from November, when the reserve was set up.
    expect([october - september, november - october]).toEqual([30000, 10000]);
    expect(december).toBe(await current());
    expect(december).toBe(before + 25000);
  });
});

describe("saveReserve validation", () => {
  it.each<[string, Partial<ReserveInput>, string]>([
    ["no target", { target_cents: 0 }, "Informe o valor da sua reserva"],
    ["a negative target", { target_cents: -100 }, "Informe o valor da sua reserva"],
    ["a fraction of a cent", { target_cents: 10.5 }, "Informe o valor da sua reserva"],
    ["a negative extra amount", { extra_cents: -1 }, "fora das contas inválido"],
    ["a negative deposit", { monthly_cents: -1 }, "Valor por mês inválido"],
    ["a CDI share above 500%", { cdi_share: 5.01 }, "percentual do CDI"],
    ["a CDI share that is not a number", { cdi_share: NaN }, "percentual do CDI"],
    ["a CDI rate above 100%", { cdi_rate: 1.01 }, "taxa do CDI"],
    ["a negative CDI rate", { cdi_rate: -0.01 }, "taxa do CDI"],
    ["a fixed rate above 100%", { yield_kind: "fixed", fixed_rate: 1.01 }, "rendimento entre 0% e 100%"],
    ["a negative fixed rate", { yield_kind: "fixed", fixed_rate: -0.01 }, "rendimento entre 0% e 100%"],
    ["an unknown yield", { yield_kind: "stocks" as never }, "Rendimento inválido"],
    ["too many steps", { milestones: Array.from({ length: 31 }, (_, i) => (i + 1) * 100) }, "Use no máximo 30 etapas"],
    ["an unknown plan", { plan_mode: "weekly" as never }, "Plano inválido"],
    ["a plan by date with no month", { plan_mode: "date" }, "Escolha um mês depois deste"],
    ["the current month", { plan_mode: "date", target_month: "2026-12" }, "Escolha um mês depois deste"],
    ["a month that does not exist", { plan_mode: "date", target_month: "2027-13" }, "Escolha um mês depois deste"],
    ["an unknown account", { account_ids: [999] }, "Conta não encontrada"],
  ])("rejects %s and saves nothing", async (_, input, message) => {
    await expect(saveReserve(q, plan(input), TODAY)).rejects.toThrow(message);
    expect(await readReserve(q, TODAY)).toBeNull();
  });

  it("keeps the previous plan when an edit is rejected", async () => {
    await saveReserve(q, plan(), TODAY);
    await expect(saveReserve(q, plan({ target_cents: 100, account_ids: [savings, 999] }), TODAY)).rejects.toThrow("Conta não encontrada");
    expect((await read()).plan).toMatchObject({ target_cents: 2500000, account_ids: [savings] });
  });
});

describe("celebrations", () => {
  it("does not celebrate what was already there at the setup, only the next step", async () => {
    await adjustBalance(q, { account_id: savings, target_cents: 300000, date: "2026-12-01" });
    await saveReserve(q, plan(), TODAY);
    // 3.000,00 is a step of its own.
    expect(await celebrated()).toBe(300000);
    expect(await pendingCelebration()).toBeNull();

    await transfer(checking, savings, 199999, TODAY);
    expect(await pendingCelebration()).toBeNull();
    await transfer(checking, savings, 1, TODAY);
    expect(await pendingCelebration()).toBe(500000);

    await markCelebrated(q, 500000);
    expect(await pendingCelebration()).toBeNull();
  });

  it("never goes back", async () => {
    await saveReserve(q, plan(), TODAY);
    await markCelebrated(q, 500000);
    await markCelebrated(q, 100000);
    expect(await celebrated()).toBe(500000);
    await expect(markCelebrated(q, -1)).rejects.toThrow("Etapa inválida");
  });

  it.each<[string, number[] | null]>([
    ["custom steps", [100000, 500000]],
    ["generated steps", null],
  ])("keeps a pending celebration when only the monthly plan changes (%s)", async (_, milestones) => {
    await saveReserve(q, plan({ milestones }), TODAY);
    await transfer(checking, savings, 100000, TODAY);
    expect(await pendingCelebration()).toBe(100000);
    await saveReserve(q, plan({ milestones, monthly_cents: 50000 }), TODAY);
    expect((await read()).plan.monthly_cents).toBe(50000);
    expect(await pendingCelebration()).toBe(100000);
  });

  it("does not celebrate steps reached only because the plan changed", async () => {
    await saveReserve(q, plan(), TODAY);
    await saveReserve(q, plan({ extra_cents: 600000 }), TODAY);
    expect(await pendingCelebration()).toBeNull();
    await saveReserve(q, plan({ extra_cents: 600000, milestones: [550000] }), TODAY);
    expect(await pendingCelebration()).toBeNull();
  });
});

describe("yield", () => {
  beforeEach(async () => {
    await adjustBalance(q, { account_id: savings, target_cents: 1000000, date: "2026-12-01" });
    // A Monday; most estimates below are read on the next one.
    await saveReserve(q, plan(), "2026-12-07");
  });

  it("counts closed business days since the setup", async () => {
    expect((await read("2026-12-07")).pending_yield_cents).toBe(0);
    expect((await read("2026-12-08")).pending_yield_cents).toBe(0);
    expect((await read("2026-12-09")).pending_yield_cents).toBe(508);
    // Four days (8 to 11): 10.000,00 x (1,00050788^4 - 1) = 20,33. The weekend adds nothing.
    expect((await read(TODAY)).pending_yield_cents).toBe(2033);
  });

  it.each<[string, Partial<ReserveInput>, number]>([
    // 10.000,00 x (1,005^(12 x 4 / 252) - 1) = 9,50
    ["the savings account", { yield_kind: "savings" }, 950],
    // 10.000,00 x (1,1365^(4 / 252) - 1), the same as the CDI at that rate.
    ["a fixed rate", { yield_kind: "fixed", fixed_rate: 0.1365, cdi_rate: 0, cdi_share: 0 }, 2033],
    ["nothing", { yield_kind: "none" }, 0],
  ])("estimates with the yield of %s", async (_, input, cents) => {
    await saveReserve(q, plan(input), TODAY);
    expect((await read()).pending_yield_cents).toBe(cents);
  });

  it("does not restart the estimate when the plan is edited", async () => {
    await saveReserve(q, plan({ monthly_cents: 50000 }), TODAY);
    expect(await read()).toMatchObject({ plan: { yield_since: "2026-12-07" }, pending_yield_cents: 2033 });
  });

  it("posts the yield as a balance adjustment and does not count it twice", async () => {
    await postReserveYield(q, { account_id: savings, amount_cents: 2033 }, TODAY);

    expect(await read()).toMatchObject({ current_cents: 1002033, accounts: [{ balance_cents: 1002033 }], pending_yield_cents: 0 });
    const posted = await q.all("SELECT type, amount_cents, paid, account_id, reserve_kind, reserve_reason FROM transactions WHERE description = 'Rendimento da reserva'");
    expect(posted).toEqual([{ type: "adjustment", amount_cents: 2033, paid: 1, account_id: savings, reserve_kind: "yield", reserve_reason: null }]);
    expect((await reserveMovements(q))[0]).toMatchObject({ reserve_kind: "yield", reason: null, other_account: null, cents: 2033, balance_cents: 1002033 });
    expect(await q.all("SELECT id FROM transactions WHERE type = 'income'")).toEqual([]);
    // The next day yields once, on the new balance: 10.020,33 x 0,050788% = 5,09.
    expect((await read("2026-12-15")).pending_yield_cents).toBe(509);
  });

  it("restarts the estimate when the linked accounts change", async () => {
    await saveReserve(q, plan({ account_ids: [savings, vault] }), TODAY);
    expect(await read()).toMatchObject({ plan: { yield_since: TODAY }, pending_yield_cents: 0 });
  });

  it("never moves the start of the estimate back", async () => {
    await postReserveYield(q, { account_id: savings, amount_cents: 100 }, "2026-12-07");
    expect((await read()).plan.yield_since).toBe("2026-12-07");
  });

  it("rejects an account outside the reserve and an empty amount", async () => {
    await expect(postReserveYield(q, { account_id: checking, amount_cents: 2033 }, TODAY)).rejects.toThrow("Escolha uma conta da reserva");
    await expect(postReserveYield(q, { account_id: savings, amount_cents: 0 }, TODAY)).rejects.toThrow("Informe o valor do rendimento");
    expect(await read()).toMatchObject({ current_cents: 1000000, pending_yield_cents: 2033 });
  });
});

describe("saveReserveWithAccount", () => {
  const account = (input: Partial<NewReserveAccount> = {}): NewReserveAccount => ({ name: "Reserva", institution: "nubank", color: "820ad1", balance_cents: 150000, ...input });

  it("opens an account outside the Saldo Geral with its balance and links it", async () => {
    const id = await inTx((t) => saveReserveWithAccount(t, plan({ account_ids: [] }), account(), TODAY));

    expect(await read()).toMatchObject({
      plan: { account_ids: [id], target_cents: 2500000 },
      accounts: [{ id, name: "Reserva", institution: "nubank", color: "820ad1", balance_cents: 150000, include_in_total: 0 }],
      current_cents: 150000,
    });
    expect(await balances()).toMatchObject({ Reserva: 150000, Corrente: 0 });
    expect((await reserveMovements(q)).map((m) => [m.date, m.description, m.cents, m.reserve_kind])).toEqual([[TODAY, "Saldo inicial", 150000, null]]);
    // What was already saved is neither income of the month nor a step to celebrate.
    expect(await monthTotals("2026-12")).toMatchObject({ income: 0, expense: 0 });
    expect(await celebrated()).toBe(100000);
  });

  it("keeps the accounts that were chosen", async () => {
    await adjustBalance(q, { account_id: savings, target_cents: 20000, date: "2026-12-01" });
    const id = await inTx((t) => saveReserveWithAccount(t, plan({ account_ids: [savings, vault] }), account(), TODAY));
    expect(await read()).toMatchObject({ plan: { account_ids: [savings, vault, id] }, current_cents: 170000 });
  });

  it("starts empty when nothing was saved yet", async () => {
    await inTx((t) => saveReserveWithAccount(t, plan({ account_ids: [] }), account({ balance_cents: 0 }), TODAY));
    expect(await read()).toMatchObject({ accounts: [{ name: "Reserva", balance_cents: 0 }], current_cents: 0 });
    expect(await reserveMovements(q)).toEqual([]);
  });

  it("yields on the opening balance from the next business day", async () => {
    await inTx((t) => saveReserveWithAccount(t, plan({ account_ids: [] }), account({ balance_cents: 1000000 }), TODAY));
    expect((await read("2026-12-15")).pending_yield_cents).toBe(0);
    expect((await read("2026-12-16")).pending_yield_cents).toBe(508);
  });

  const invalid: [string, Partial<NewReserveAccount>, Partial<ReserveInput>, string][] = [
    ["a blank name", { name: "  " }, {}, "Informe o nome da conta"],
    ["a negative balance", { balance_cents: -1 }, {}, "Informe quanto você já tem guardado"],
    ["a fraction of a cent", { balance_cents: 10.5 }, {}, "Informe quanto você já tem guardado"],
    ["a balance that is not a number", { balance_cents: NaN }, {}, "Informe quanto você já tem guardado"],
    // Found only after the account was inserted.
    ["an invalid target", {}, { target_cents: 0 }, "Informe o valor da sua reserva"],
    ["an unknown linked account", {}, { account_ids: [999] }, "Conta não encontrada"],
  ];
  it.each(invalid)("leaves nothing behind with %s", async (_, accountInput, input, message) => {
    const before = await snapshot();
    await expect(inTx((t) => saveReserveWithAccount(t, plan(input), account(accountInput), TODAY))).rejects.toThrow(message);
    expect(await snapshot()).toEqual(before);
  });

  it("keeps the plan that existed when the new account is rejected", async () => {
    await saveReserve(q, plan(), TODAY);
    const before = await snapshot();
    await expect(inTx((t) => saveReserveWithAccount(t, plan({ target_cents: 0 }), account(), TODAY))).rejects.toThrow("Informe o valor da sua reserva");
    expect(await snapshot()).toEqual(before);
  });
});

describe("moveReserve", () => {
  const move = (input: Partial<MoveInput> = {}) => inTx((t) => moveReserve(t, { kind: "deposit", amount_cents: 30000, account_id: savings, other_account_id: checking, date: TODAY, ...input }, TODAY));
  const row = (id: number) => q.get("SELECT type, amount_cents, account_id, to_account_id, paid, date, notes, reserve_kind, reserve_reason FROM transactions WHERE id = ?", [id]);

  beforeEach(async () => {
    await adjustBalance(q, { account_id: checking, target_cents: 500000, date: "2026-12-01" });
    await adjustBalance(q, { account_id: savings, target_cents: 100000, date: "2026-12-01" });
    await saveReserve(q, plan(), "2026-12-01");
  });

  it("deposits from another account as a transfer", async () => {
    const id = await move({ notes: "  décimo terceiro " });
    expect(await row(id)).toEqual({ type: "transfer", amount_cents: 30000, account_id: checking, to_account_id: savings, paid: 1, date: TODAY, notes: "décimo terceiro", reserve_kind: "deposit", reserve_reason: null });
    expect(await balances()).toEqual({ Corrente: 470000, Poupança: 130000, Cofre: 0 });
    expect(await current()).toBe(130000);
  });

  it("withdraws to another account as a transfer, with the reason", async () => {
    const id = await move({ kind: "withdrawal", reason: "health" });
    expect(await row(id)).toEqual({ type: "transfer", amount_cents: 30000, account_id: savings, to_account_id: checking, paid: 1, date: TODAY, notes: null, reserve_kind: "withdrawal", reserve_reason: "health" });
    expect(await balances()).toEqual({ Corrente: 530000, Poupança: 70000, Cofre: 0 });
    expect(await current()).toBe(70000);
  });

  it("deposits from outside as income", async () => {
    const id = await move({ other_account_id: null });
    expect(await row(id)).toMatchObject({ type: "income", amount_cents: 30000, account_id: savings, to_account_id: null, reserve_kind: "deposit", reserve_reason: null });
    expect(await balances()).toEqual({ Corrente: 500000, Poupança: 130000, Cofre: 0 });
  });

  it("withdraws to outside as an expense", async () => {
    const id = await move({ kind: "withdrawal", other_account_id: null, reason: "car" });
    expect(await row(id)).toMatchObject({ type: "expense", amount_cents: -30000, account_id: savings, to_account_id: null, reserve_kind: "withdrawal", reserve_reason: "car" });
    expect(await balances()).toEqual({ Corrente: 500000, Poupança: 70000, Cofre: 0 });
  });

  it("counts in the month only what came from outside or left the accounts", async () => {
    await move({ amount_cents: 1000 });
    await move({ kind: "withdrawal", amount_cents: 2000 });
    expect(await monthTotals("2026-12")).toMatchObject({ income: 0, expense: 0 });
    await move({ amount_cents: 4000, other_account_id: null });
    await move({ kind: "withdrawal", amount_cents: 8000, other_account_id: null });
    expect(await monthTotals("2026-12")).toMatchObject({ income: 4000, expense: -8000 });
  });

  it("stores a reason only for withdrawals, where it is optional", async () => {
    expect(await row(await move({ reason: "health" }))).toMatchObject({ reserve_kind: "deposit", reserve_reason: null });
    expect(await row(await move({ kind: "withdrawal" }))).toMatchObject({ reserve_kind: "withdrawal", reserve_reason: null });
  });

  it("lists the moves with their details and the balance after each one", async () => {
    await move({ amount_cents: 50000, date: "2026-12-03", notes: "Salário" });
    await move({ kind: "withdrawal", amount_cents: 20000, date: "2026-12-10", reason: "home", notes: "Encanador" });
    // Posted later, with a date between the other two.
    await move({ amount_cents: 7000, date: "2026-12-05", other_account_id: null });
    await move({ kind: "withdrawal", amount_cents: 1000, date: "2026-12-10", other_account_id: null, reason: "other" });

    const rows = await reserveMovements(q);
    expect(rows.map((r) => [r.date, r.reserve_kind, r.reason, r.notes, r.other_account, r.cents, r.balance_cents])).toEqual([
      ["2026-12-10", "withdrawal", "other", null, null, -1000, 136000],
      ["2026-12-10", "withdrawal", "home", "Encanador", "Corrente", -20000, 137000],
      ["2026-12-05", "deposit", null, null, null, 7000, 157000],
      ["2026-12-03", "deposit", null, "Salário", "Corrente", 50000, 150000],
      ["2026-12-01", null, null, null, null, 100000, 100000],
    ]);
    expect(rows[0].balance_cents).toBe(await current());
  });

  it("takes out the whole balance, and not one cent more", async () => {
    await expect(move({ kind: "withdrawal", amount_cents: 100001 })).rejects.toThrow("maior do que o saldo guardado nesta conta");
    expect(await current()).toBe(100000);
    await move({ kind: "withdrawal", amount_cents: 100000 });
    expect(await current()).toBe(0);
  });

  it("does not move money between two accounts of the reserve", async () => {
    await saveReserve(q, plan({ account_ids: [savings, vault] }), TODAY);
    await expect(move({ other_account_id: vault })).rejects.toThrow("já faz parte da reserva");
  });

  it("stops calling it a deposit when the edited transfer takes money out", async () => {
    const id = await move();
    await q.run("UPDATE transactions SET account_id = ?, to_account_id = ? WHERE id = ?", [savings, checking, id]);
    expect((await reserveMovements(q)).find((m) => m.id === id)).toMatchObject({ cents: -30000, reserve_kind: null });
  });

  it("looks at the balance of the chosen account, not of the whole reserve", async () => {
    await saveReserve(q, plan({ account_ids: [savings, vault] }), TODAY);
    await expect(move({ kind: "withdrawal", account_id: vault, amount_cents: 1 })).rejects.toThrow("maior do que o saldo guardado nesta conta");
    // A pending deposit is not there yet.
    await transfer(checking, vault, 5000, TODAY, false);
    await expect(move({ kind: "withdrawal", account_id: vault, amount_cents: 5000 })).rejects.toThrow("maior do que o saldo guardado nesta conta");
  });

  const invalid: [string, () => Partial<MoveInput>, string][] = [
    ["zero", () => ({ amount_cents: 0 }), "Informe o valor"],
    ["a negative amount", () => ({ amount_cents: -100 }), "Informe o valor"],
    ["a fraction of a cent", () => ({ amount_cents: 10.5 }), "Informe o valor"],
    ["an amount that is not a number", () => ({ amount_cents: NaN }), "Informe o valor"],
    ["the same account on both sides", () => ({ other_account_id: savings }), "Escolha duas contas diferentes"],
    ["an account outside the reserve", () => ({ account_id: vault }), "Escolha uma conta da reserva"],
    ["an unknown other account", () => ({ other_account_id: 999 }), "Conta não encontrada"],
    ["an unknown reason", () => ({ reason: "travel" as never }), "Motivo inválido"],
    ["an empty date", () => ({ date: "" }), "Informe uma data válida"],
    ["a date in another format", () => ({ date: "14/12/2026" }), "Informe uma data válida"],
    ["a day that does not exist", () => ({ date: "2026-02-31" }), "Informe uma data válida"],
    ["a future date", () => ({ date: "2099-01-01" }), "Escolha uma data até hoje"],
    ["an unknown move", () => ({ kind: "loan" as never }), "Movimento inválido"],
  ];
  for (const kind of ["deposit", "withdrawal"] as const) {
    it.each(invalid)(`rejects a ${kind} with %s and writes nothing`, async (_, input, message) => {
      const before = await snapshot();
      await expect(move({ kind, ...input() })).rejects.toThrow(message);
      expect(await snapshot()).toEqual(before);
    });
  }

  describe("as a lançamento", () => {
    const listed = async () => (await listTransactions({ start: "2026-12-02", end: "2026-12-31" })).map((t) => [t.id, t.type, t.amount_cents, t.reserve_kind]);

    it("shows in the normal listing with its kind", async () => {
      const deposit = await move({ date: "2026-12-05" });
      const withdrawal = await move({ kind: "withdrawal", date: "2026-12-06", other_account_id: null, amount_cents: 1000 });
      const [plain] = await transfer(checking, savings, 200, "2026-12-07");
      await postReserveYield(q, { account_id: savings, amount_cents: 50 }, "2026-12-09");
      const rows = await listed();
      expect(rows).toHaveLength(4);
      expect(rows).toEqual(
        expect.arrayContaining([
          [deposit, "transfer", 30000, "deposit"],
          [withdrawal, "expense", -1000, "withdrawal"],
          [plain, "transfer", 200, null],
          [expect.any(Number), "adjustment", 50, "yield"],
        ]),
      );
    });

    it("follows an edit of a transfer made with the normal form", async () => {
      const id = await move({ kind: "withdrawal", reason: "job" });
      await inTx((t) => updateTransaction(t, id, { description: "Aluguel", amount_cents: 45000, date: "2026-12-09", paid: true, origin: { type: "account", id: savings }, to_account_id: vault, category_id: null, notes: "dezembro", tag_ids: [] }));

      expect(await listed()).toEqual([[id, "transfer", 45000, "withdrawal"]]);
      expect((await reserveMovements(q))[0]).toEqual({ id, date: "2026-12-09", description: "Aluguel", type: "transfer", reserve_kind: "withdrawal", reason: "job", notes: "dezembro", other_account: "Cofre", cents: -45000, balance_cents: 55000 });
      expect(await balances()).toEqual({ Corrente: 500000, Poupança: 55000, Cofre: 45000 });
    });

    it("keeps the sign when the value of an outside withdrawal is edited", async () => {
      const id = await move({ kind: "withdrawal", other_account_id: null, reason: "car" });
      await inTx((t) => updateTransaction(t, id, { amount_cents: 1000 }));
      expect((await reserveMovements(q))[0]).toMatchObject({ id, reserve_kind: "withdrawal", reason: "car", cents: -1000, balance_cents: 99000 });
      expect(await current()).toBe(99000);
    });

    it("gives the money back when it is deleted", async () => {
      const id = await move();
      await inTx((t) => deleteTransaction(t, id));
      expect(await balances()).toEqual({ Corrente: 500000, Poupança: 100000, Cofre: 0 });
      expect(await listed()).toEqual([]);
    });
  });
});

describe("removing", () => {
  it("deletes the reserve and leaves the lançamentos untouched", async () => {
    await adjustBalance(q, { account_id: savings, target_cents: 100000, date: "2026-12-01" });
    await saveReserve(q, plan(), "2026-12-07");
    await postReserveYield(q, { account_id: savings, amount_cents: 500 }, TODAY);
    const before = await q.all("SELECT * FROM transactions ORDER BY id");

    await deleteReserve(q);

    expect(await readReserve(q, TODAY)).toBeNull();
    expect(await q.all("SELECT * FROM transactions ORDER BY id")).toEqual(before);
    expect(await q.all("SELECT * FROM reserve_accounts")).toEqual([]);
  });

  it("unlinks an empty account that is deleted", async () => {
    await adjustBalance(q, { account_id: savings, target_cents: 100000, date: "2026-12-01" });
    await saveReserve(q, plan({ account_ids: [savings, vault] }), TODAY);
    await deleteAccount(q, vault);
    expect(await read()).toMatchObject({ plan: { account_ids: [savings] }, current_cents: 100000 });
  });
});
