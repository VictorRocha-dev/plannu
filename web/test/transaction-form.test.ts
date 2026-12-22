// @ts-nocheck -- uses the legacy SQLite layer (numeric ids), deleted in the next step of the migration to the Spring API.
import { beforeEach, describe, expect, it } from "vitest";
import { filterOptions } from "@/components/ui/Select";
import { NO_PLACE, placeFromValue, placeInForm, placeValue } from "@/components/finance/transaction-form/budget-place";
import { newTagValue, tagInput, tagToCreate } from "@/components/finance/transaction-form/tag-values";
import { installmentAmounts } from "@/domain/installments";
import { createTransaction, saveAccount, saveCard, saveTag, updateTransaction, type TransactionInput } from "@/server/mutations";
import { createDb, migrate, sql, type Q } from "@/server/sql";

let q: Q;
let base: TransactionInput;
let card: number;
const rows = () => q.all<{ amount_cents: number; invoice_month: string | null }>("SELECT amount_cents, invoice_month FROM transactions ORDER BY id");
const tagNames = async (id: number) => (await q.all<{ name: string }>("SELECT g.name FROM transaction_tags tt JOIN tags g ON g.id = tt.tag_id WHERE tt.transaction_id = ? ORDER BY g.name", [id])).map((t) => t.name);

beforeEach(async () => {
  const db = createDb(":memory:");
  await migrate(db);
  q = sql(db);
  const account = await saveAccount(q, { name: "Itau" });
  card = await saveCard(q, { name: "Itaú", limit_cents: 500000, closing_day: 4, due_day: 10 });
  base = { kind: "expense", description: "TV", amount_cents: 10000, date: "2026-12-12", paid: true, origin: { type: "account", id: account }, category_id: null };
});

describe("installment value", () => {
  it("splits the typed value when it is the total, with the remainder on the first one", async () => {
    const shown = installmentAmounts(10000, 3, "total");
    await createTransaction(q, { ...base, repeat: { mode: "installment", count: 3, periodicity: "monthly", value: "total" } });
    expect(shown).toEqual([3334, 3333, 3333]);
    expect((await rows()).map((r) => -r.amount_cents)).toEqual(shown);
  });

  it("repeats the typed value when it is the one of each installment", async () => {
    const shown = installmentAmounts(10000, 3, "each");
    await createTransaction(q, { ...base, repeat: { mode: "installment", count: 3, periodicity: "monthly", value: "each" } });
    expect(shown).toEqual([10000, 10000, 10000]);
    expect((await rows()).map((r) => -r.amount_cents)).toEqual(shown);
  });

  it("keeps the total as the default, and transfers positive", async () => {
    const reserve = await saveAccount(q, { name: "Reserva" });
    await createTransaction(q, { ...base, kind: "transfer", to_account_id: reserve, repeat: { mode: "installment", count: 2, periodicity: "monthly" } });
    expect((await rows()).map((r) => r.amount_cents)).toEqual([5000, 5000]);
  });
});

describe("bill chosen when creating", () => {
  const onCard = (patch: Partial<TransactionInput>) => createTransaction(q, { ...base, origin: { type: "card", id: card }, ...patch });

  it("follows the date when nothing was chosen", async () => {
    await onCard({});
    expect((await rows())[0].invoice_month).toBe("2027-01");
  });

  it("starts the installments on the chosen bill", async () => {
    await onCard({ invoice_month: "2027-02", repeat: { mode: "installment", count: 3, periodicity: "monthly" } });
    expect((await rows()).map((r) => r.invoice_month)).toEqual(["2027-02", "2027-03", "2027-04"]);
  });

  it("moves a fixed charge by the same months", async () => {
    await onCard({ invoice_month: "2026-12", repeat: { mode: "fixed", periodicity: "monthly" } });
    expect((await rows()).slice(0, 3).map((r) => r.invoice_month)).toEqual(["2026-12", "2027-01", "2027-02"]);
  });
});

describe("tags created from the form", () => {
  it("offers to create only a name that does not exist", () => {
    expect(tagToCreate("  Viagem   2027 ", ["Orbit"])).toBe("Viagem 2027");
    expect(tagToCreate("orbit", ["Orbit"])).toBeNull();
    expect(tagToCreate("   ", [])).toBeNull();
  });

  it("separates existing tags from new ones", () => {
    expect(tagInput(["3", newTagValue("Viagem"), "7"])).toEqual({ tag_ids: ["3", "7"], new_tags: ["Viagem"] });
  });

  it("creates the tag once, for the whole series, and reuses an existing name", async () => {
    const orbit = await saveTag(q, "Orbit");
    const ids = await createTransaction(q, { ...base, tag_ids: [], new_tags: ["Viagem", "orbit"], repeat: { mode: "installment", count: 2, periodicity: "monthly" } });
    for (const id of ids) expect(await tagNames(id)).toEqual(["Orbit", "Viagem"]);
    expect(await q.all("SELECT id FROM tags WHERE name = 'orbit' COLLATE NOCASE")).toEqual([{ id: orbit }]);
  });

  it("creates it when editing too, keeping the chosen ones", async () => {
    const orbit = await saveTag(q, "Orbit");
    const [id] = await createTransaction(q, base);
    await updateTransaction(q, id, { tag_ids: [orbit], new_tags: ["Viagem"] });
    expect(await tagNames(id)).toEqual(["Orbit", "Viagem"]);
  });
});

describe("part of the budget in the form", () => {
  const part = (id: number) => ({ id, name: `Part ${id}`, icon: "home", color: "5468dc", kind: "spending" as const, amount_cents: 10000 });
  const plan = { total_cents: 100000, parts: [part(1), part(2)] };
  const last = { 10: 1, 11: "free", 12: 9 } as const;

  it("follows the category until the user picks a place", () => {
    expect(["10", "11", "13", ""].map((category) => placeInForm(undefined, category, last, plan))).toEqual([1, "free", null, null]);
  });

  it("ignores a part that no longer exists", () => {
    expect(placeInForm(undefined, "12", last, plan)).toBeNull();
    expect(placeInForm(9, "10", last, plan)).toBeNull();
  });

  it("never changes what the user picked, an empty choice included", () => {
    expect(placeInForm(2, "10", last, plan)).toBe(2);
    expect(placeInForm("free", "10", last, plan)).toBe("free");
    expect(placeInForm(null, "10", last, plan)).toBeNull();
  });

  it("keeps a place through the field value", () => {
    for (const place of ["1", "free", null] as const) expect(placeFromValue(placeValue(place))).toBe(place);
    expect(placeFromValue(NO_PLACE)).toBeNull();
  });
});

describe("option search", () => {
  it("finds a subcategory by its name or its parent's, ignoring accents", () => {
    const options = [{ value: "1", label: "Alimentação" }, { value: "2", label: "Mercado", parent: "Alimentação", indent: true }, { value: "3", label: "Moradia" }];
    expect(filterOptions(options, "alimentacao").map((o) => o.value)).toEqual(["1", "2"]);
    expect(filterOptions(options, "merc").map((o) => o.value)).toEqual(["2"]);
  });
});
