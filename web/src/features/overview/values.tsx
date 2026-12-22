import { formatAmount } from "@/domain/money";

export const money = (cents: number, hidden: boolean) => (hidden ? "R$ •••••" : `R$ ${formatAmount(cents)}`);

/** Big value of a widget: small muted "R$" and the number. */
export function BigValue({ cents, hidden }: { cents: number; hidden: boolean }) {
  return (
    <span className="num">
      <span className="mr-1.5 text-[14px] font-normal text-ink-muted">R$</span>
      {hidden ? "•••••" : formatAmount(cents)}
    </span>
  );
}
