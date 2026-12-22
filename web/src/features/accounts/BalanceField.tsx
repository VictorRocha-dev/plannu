"use client";

import { CircleMinusIcon, CirclePlusIcon } from "@/components/icons";
import { TextField } from "@/components/ui/Field";
import { readTypedMoney } from "@/components/ui/MoneyField";
import { Tooltip } from "@/components/ui/Tooltip";

const DECIMAL = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Amount and sign are kept apart so "-0,00" can be shown before any digit is typed. */
export type Balance = { cents: number | null; negative: boolean };

export const toBalance = (cents: number): Balance => ({ cents: Math.abs(cents), negative: cents < 0 });
export const balanceCents = ({ cents, negative }: Balance) => (cents ? (negative ? -cents : cents) : 0);

/** Account balance in reais: fixed "R$" and a button inside the field that flips the sign (typing "-" works too). */
export function BalanceField({ label, value, onChange, autoFocus }: { label: string; value: Balance; onChange: (value: Balance) => void; autoFocus?: boolean }) {
  const { cents, negative } = value;
  const flip = negative ? "Deixar saldo positivo" : "Deixar saldo negativo";
  const SignIcon = negative ? CirclePlusIcon : CircleMinusIcon;
  return (
    <TextField
      label={label}
      prefix="R$"
      inputMode="numeric"
      autoComplete="off"
      placeholder="0,00"
      autoFocus={autoFocus}
      className="[&_input]:tabular-nums"
      value={cents === null && !negative ? "" : `${negative ? "-" : ""}${DECIMAL.format((cents ?? 0) / 100)}`}
      onChange={(e) => onChange({ cents: readTypedMoney(e.target.value), negative: e.target.value.includes("-") })}
      suffix={
        <Tooltip content={flip}>
          <button type="button" aria-label={flip} onClick={() => onChange({ cents, negative: !negative })} className="grid size-8 place-items-center rounded-lg text-ink-muted hover:bg-surface-muted hover:text-ink">
            <SignIcon aria-hidden="true" className="size-5" />
          </button>
        </Tooltip>
      }
    />
  );
}
