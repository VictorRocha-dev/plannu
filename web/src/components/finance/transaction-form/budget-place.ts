import type { BudgetPlace, BudgetPlan } from "@/domain/budget";
import type { Transaction } from "@/domain/types";

/** Moves of the reserve are not spending. */
export const canHavePlace = (t: Transaction) => t.type === "expense" && !t.reserve_kind;

// Values of the "Orçamento" field: the id of a part, "free", or "none" to take the expense out of its part.

/** Picked in the list to leave the budget; the field itself shows it as empty. */
export const NO_PLACE = "none";

export const placeValue = (place: BudgetPlace) => (place === null ? "" : String(place));
export const placeFromValue = (value: string): BudgetPlace => (value === "free" ? value : value === NO_PLACE || value === "" ? null : value);

/**
 * Where the expense in the form counts. A choice of the user always stays (null included); until there is one (undefined),
 * it follows the category, with the place picked last for it.
 */
export function placeInForm(picked: BudgetPlace | undefined, category: string, lastPlaces: Record<string, BudgetPlace>, plan: BudgetPlan): BudgetPlace {
  const place = picked === undefined ? (lastPlaces[category] ?? null) : picked;
  return place !== null && place !== "free" && !plan.parts.some((p) => p.id === place) ? null : place;
}
