import type { ReactNode, Ref } from "react";
import type { IsoDate } from "@/domain/dates";
import { formatBRL } from "@/domain/money";
import type { QuotedClass } from "@/server/api/market-types";
import { CLASS_INFO, quantityDecimals } from "./classes";
import { PriceField } from "./PriceField";
import { QuantityField } from "./QuantityField";

export type QuotedValues = { quantity: number | null; /** Of one, in reais. */ price: number | null };

/** Total in cents. */
export const quotedTotal = ({ quantity, price }: QuotedValues) => (quantity && price ? Math.round(quantity * price * 100) : 0);

type Props = QuotedValues & {
  assetClass: QuotedClass;
  symbol: string | null;
  date: IsoDate;
  today: IsoDate;
  onChange: (patch: Partial<QuotedValues>) => void;
  /** Selling: what was received instead of what was paid. */
  selling?: boolean;
  /** Under the quantity: "Tudo" when selling. */
  quantityAside?: ReactNode;
  quantityError?: string | null;
  quantityRef?: Ref<HTMLInputElement>;
};

/** Quantidade | Preço por unidade, and the total as it is typed. */
export function QuotedFields({ assetClass, symbol, date, today, quantity, price, onChange, selling = false, quantityAside, quantityError, quantityRef }: Props) {
  const unit = CLASS_INFO[assetClass].unit ?? ["unidade", "unidades"];
  const total = quotedTotal({ quantity, price });
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div>
          <QuantityField
            ref={quantityRef}
            label={selling ? "Quantidade vendida" : "Quantidade"}
            value={quantity}
            onChange={(value) => onChange({ quantity: value })}
            decimals={quantityDecimals(assetClass)}
            hint={assetClass === "crypto" ? "Pode ter casas decimais, como 0,005." : `Em ${unit[1]}.`}
            error={quantityError}
          />
          {quantityAside}
        </div>
        <PriceField assetClass={assetClass} symbol={symbol} date={date} today={today} value={price} onChange={(value) => onChange({ price: value })} label={selling ? `Preço de venda por ${unit[0]}` : "Preço por unidade"} />
      </div>
      <div aria-live="polite" className="num flex items-baseline justify-between gap-3 rounded-2xl bg-surface-muted px-4 py-3">
        <span className="text-[14px] text-ink-muted">{selling ? "Total recebido" : "Total"}</span>
        <span className="text-[18px] leading-7 font-semibold tracking-tight text-ink">{formatBRL(total)}</span>
      </div>
    </div>
  );
}
