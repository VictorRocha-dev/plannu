const BRL = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** 123456 → "1.234,56" (no currency). */
export const formatAmount = (cents: number) => BRL.format(cents / 100 || 0); // "|| 0": the sum of nothing can be -0.

/** 123456 → "R$ 1.234,56"; negative → "R$ -1.234,56". */
export const formatBRL = (cents: number) => `R$ ${formatAmount(cents)}`;

/** Splits a total into `n` installments in cents; the remainder goes to the first one. */
export function splitInstallments(totalCents: number, n: number): number[] {
  const sign = totalCents < 0 ? -1 : 1;
  const abs = Math.abs(totalCents);
  const base = Math.floor(abs / n);
  const rest = abs - base * n;
  return Array.from({ length: n }, (_, i) => sign * (i === 0 ? base + rest : base));
}
