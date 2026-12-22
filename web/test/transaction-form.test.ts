import { describe, expect, it } from "vitest";
import { filterOptions } from "@/components/ui/Select";
import { NO_PLACE, placeFromValue, placeInForm, placeValue } from "@/components/finance/transaction-form/budget-place";
import { newTagValue, tagInput, tagToCreate } from "@/components/finance/transaction-form/tag-values";
import { installmentAmounts } from "@/domain/installments";

describe("installment value", () => {
  it("splits the typed value when it is the total, with the remainder on the first one", () => {
    expect(installmentAmounts(10000, 3, "total")).toEqual([3334, 3333, 3333]);
  });

  it("repeats the typed value when it is the one of each installment", () => {
    expect(installmentAmounts(10000, 3, "each")).toEqual([10000, 10000, 10000]);
  });

  it("keeps the total as the default", () => {
    expect(installmentAmounts(10000, 2)).toEqual([5000, 5000]);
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

});

describe("part of the budget in the form", () => {
  const part = (id: string) => ({ id, name: `Part ${id}`, icon: "home", color: "5468dc", kind: "spending" as const, amount_cents: 10000 });
  const plan = { total_cents: 100000, parts: [part("1"), part("2")] };
  const last = { 10: "1", 11: "free", 12: "9" } as const;

  it("follows the category until the user picks a place", () => {
    expect(["10", "11", "13", ""].map((category) => placeInForm(undefined, category, last, plan))).toEqual(["1", "free", null, null]);
  });

  it("ignores a part that no longer exists", () => {
    expect(placeInForm(undefined, "12", last, plan)).toBeNull();
    expect(placeInForm("9", "10", last, plan)).toBeNull();
  });

  it("never changes what the user picked, an empty choice included", () => {
    expect(placeInForm("2", "10", last, plan)).toBe("2");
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
