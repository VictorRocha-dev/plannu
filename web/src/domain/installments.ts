import { splitInstallments } from "./money";

/** What the typed value of an installment purchase means: the whole purchase, or each installment. */
export type InstallmentValue = "total" | "each";

/** Value of every installment in cents. The form shows these numbers and the server saves them. */
export const installmentAmounts = (cents: number, count: number, value: InstallmentValue = "total"): number[] => (value === "each" ? Array<number>(count).fill(cents) : splitInstallments(cents, count));
