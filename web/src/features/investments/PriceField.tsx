import { useState } from "react";
import { TextField } from "@/components/ui/Field";
import { cx } from "@/lib/cx";
import { formatMoneyInput, readTypedMoney } from "@/components/ui/MoneyField";
import { Spinner } from "@/components/ui/Spinner";
import { brDate, type IsoDate } from "@/domain/dates";
import type { QuotedClass } from "@/server/api/market-types";
import { quoteLine } from "./market-status";
import { cleanQuantity, formatPrice, priceDecimals, priceInput, readQuantity } from "./text";
import { useMarket } from "./useMarket";

type QuoteAnswer = { quote: { price: number; previous: number | null; at: string } | null; stale: boolean; close: { date: IsoDate; price: number } | null };

const roundTo = (reais: number, decimals: number) => Number(reais.toFixed(decimals));

type Props = {
  assetClass: QuotedClass;
  /** Null while no asset is picked: no price to offer. */
  symbol: string | null;
  /** Day of the purchase or sale: a past one offers the close of that day. */
  date: IsoDate;
  today: IsoDate;
  /** In reais. */
  value: number | null;
  onChange: (reais: number | null) => void;
  label: string;
  error?: string | null;
};

/**
 * Price of one share or coin. A button inside the field fills it with the last price, or with the close of the day picked;
 * the person can always type what they actually paid.
 */
export function PriceField({ assetClass, symbol, date, today, value, onChange, label, error }: Props) {
  const decimals = priceDecimals(assetClass);
  const past = Boolean(date) && date < today;
  const url = symbol ? `/api/market/quote?class=${assetClass}&symbol=${encodeURIComponent(symbol)}${past ? `&date=${date}` : ""}` : null;
  const { data, loading } = useMarket<QuoteAnswer>(url, 250);
  const offered = past ? (data?.close ?? null) : data?.quote ? { date: today, price: data.quote.price } : null;

  // Coins are typed with a comma; the others fill from the cents, as every money field of the app.
  const [text, setText] = useState(() => priceInput(value, decimals));
  const [synced, setSynced] = useState(value);
  if (decimals > 2 && value !== synced) {
    setSynced(value);
    if (readQuantity(text) !== value) setText(priceInput(value, decimals));
  }
  const shown = decimals > 2 ? text : formatMoneyInput(value === null ? null : Math.round(value * 100));

  const type = (raw: string) => {
    if (decimals > 2) {
      const next = cleanQuantity(raw, decimals);
      const n = readQuantity(next);
      setText(next);
      setSynced(n);
      onChange(n);
    } else {
      const cents = readTypedMoney(raw);
      onChange(cents === null ? null : cents / 100);
    }
  };

  const buttonLabel = past ? `Usar preço de ${brDate(offered?.date ?? date).slice(0, 5)}` : "Usar último preço";
  const hint = !symbol
    ? "Escolha o investimento para ver o preço."
    : loading
      ? "Buscando o preço…"
      : past
        ? offered
          ? `Fechamento de ${brDate(offered.date)}: ${formatPrice(offered.price)}. Pode digitar o que você pagou.`
          : "Sem preço para essa data. Digite o que você pagou."
        : data?.quote
          ? quoteLine(assetClass, data.quote, new Date())
          : "Sem preço agora. Digite o que você pagou.";

  return (
    <TextField
      label={label}
      prefix="R$"
      inputMode={decimals > 2 ? "decimal" : "numeric"}
      autoComplete="off"
      placeholder="0,00"
      value={shown}
      onChange={(e) => type(e.target.value)}
      hint={hint}
      error={error}
      className={cx("[&_input]:pl-10 [&_input]:tabular-nums", offered && !loading ? (past ? "[&_input]:pr-44" : "[&_input]:pr-40") : "[&_input]:pr-12")}
      suffix={
        loading && symbol ? (
          <span className="grid h-8 w-10 place-items-center text-ink-subtle">
            <Spinner className="size-3.5" />
          </span>
        ) : offered ? (
          <button
            type="button"
            onClick={() => onChange(roundTo(offered.price, decimals))}
            className="h-8 rounded-lg bg-accent-soft px-2.5 text-[13px] font-semibold whitespace-nowrap text-accent-text transition-[filter] hover:brightness-[.97] focus-visible:outline-2 focus-visible:outline-focus max-sm:h-9 dark:hover:brightness-115"
          >
            {buttonLabel}
          </button>
        ) : null
      }
    />
  );
}
