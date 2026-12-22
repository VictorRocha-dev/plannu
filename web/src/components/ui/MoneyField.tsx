'use client';

import type { InputHTMLAttributes, ReactNode } from 'react';

import { TextField } from './Field';

const AMOUNT = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** "1.234,56" from cents. Empty when null. */
export function formatMoneyInput(cents: number | null): string {
  return cents === null ? '' : AMOUNT.format(cents / 100);
}

/** Reads typed text as cents, like a card machine: "123456" → 123456 (1.234,56). No digits → null. */
export function readTypedMoney(text: string): number | null {
  const digits = text.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
  return digits ? Number(digits) : null;
}

interface MoneyFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'defaultValue' | 'onChange' | 'type' | 'prefix'> {
  label: ReactNode;
  /** Value in cents; null when empty. */
  value: number | null;
  onChange: (cents: number | null) => void;
  hint?: ReactNode;
  error?: string | null;
  /** Hides the label visually (it stays available to screen readers). */
  hideLabel?: boolean;
}

/**
 * Money field in reais, with a fixed R$ before the number. Formats while typing: digits fill from the cents, so typing 15000 shows 150,00.
 * Same look as TextField (ported from my-hotel's CampoMoedaLuma).
 */
export function MoneyField({ value, onChange, placeholder = '0,00', className, ...props }: MoneyFieldProps) {
  return (
    <TextField
      {...props}
      prefix="R$"
      inputMode="numeric"
      autoComplete="off"
      placeholder={placeholder}
      value={formatMoneyInput(value)}
      onChange={(e) => onChange(readTypedMoney(e.target.value))}
      className={`[&_input]:h-11 [&_input]:pl-10 [&_input]:tabular-nums ${className ?? ''}`}
    />
  );
}
