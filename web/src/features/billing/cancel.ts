import type { BillingOverview } from "@/server/api/billing";

// What the cancellation screen asks and what it promises. The dates are the API's rules: canceling stops the next charges, the paid
// period stays usable until its last day, and nothing is deleted.

export type CancelReason = "too_expensive" | "missing_something" | "not_using" | "did_not_like" | "self_hosting" | "other";

/** The question of the text field follows the reason. */
export const CANCEL_REASONS: { value: CancelReason; label: string; ask: string }[] = [
  { value: "too_expensive", label: "Ficou caro para mim", ask: "Quanto caberia no seu bolso?" },
  { value: "missing_something", label: "Faltou algo que eu precisava", ask: "O que fez falta?" },
  { value: "not_using", label: "Usei pouco", ask: "O que faria você usar mais?" },
  { value: "did_not_like", label: "Não curti", ask: "O que não funcionou para você?" },
  { value: "self_hosting", label: "Vou hospedar por conta própria", ask: "Quer contar mais alguma coisa?" },
  { value: "other", label: "Outro motivo", ask: "O que aconteceu?" },
];

export const COMMENT_MAX = 500;

export const isCancelReason = (value: unknown): value is CancelReason => CANCEL_REASONS.some((r) => r.value === value);

export const reasonLabel = (value: CancelReason) => CANCEL_REASONS.find((r) => r.value === value)?.label ?? value;

/** The last day everything still works after canceling; null when nothing is paid from today on, so it is reading only right away. */
export const lastFullDay = (o: Pick<BillingOverview, "periodEndsOn">, today: string): string | null => (o.periodEndsOn && o.periodEndsOn >= today ? o.periodEndsOn : null);
