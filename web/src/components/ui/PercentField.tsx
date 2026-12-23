'use client';

import { useState, type InputHTMLAttributes, type ReactNode } from 'react';

import { TextField } from './Field';

/** Fraction → input text with comma, e.g. 0.155 → "15,5". */
const toText = (rate: number | null) => (rate === null ? '' : String(Math.round(rate * 10000) / 100).replace('.', ','));

/** Keeps only digits and one comma, at most two decimals. */
function sanitize(text: string): string {
  const cleaned = text.replace(/\./g, ',').replace(/[^\d,]/g, '');
  const [int, ...rest] = cleaned.split(',');
  return rest.length ? `${int},${rest.join('').slice(0, 2)}` : int;
}

interface PercentFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'defaultValue' | 'onChange' | 'type' | 'prefix'> {
  label: ReactNode;
  /** Rate as a fraction (0.07 = 7%); null when empty. */
  value: number | null;
  onChange: (rate: number | null) => void;
  hint?: ReactNode;
  error?: string | null;
  /** Hides the label visually (it stays available to screen readers). */
  hideLabel?: boolean;
  /** Upper bound in percent (default 100). */
  maxPercent?: number;
}

/** Percentage field: accepts "15" or "15,5" while typing, clamps to 0–maxPercent and reports the fraction. */
export function PercentField({ value, onChange, maxPercent = 100, className, ...props }: PercentFieldProps) {
  const [text, setText] = useState(() => toText(value));
  const [synced, setSynced] = useState(value);
  // Follow external changes (e.g. discard) without fighting the user's typing.
  if (value !== synced) {
    setSynced(value);
    const typed = text ? Number(text.replace(',', '.')) / 100 : null;
    if (typed !== value) setText(toText(value));
  }
  return (
    <TextField
      {...props}
      inputMode="decimal"
      autoComplete="off"
      value={text}
      suffix={<span className="pr-2 text-sm font-semibold text-ink-subtle">%</span>}
      onChange={(e) => {
        const next = sanitize(e.target.value);
        const n = next ? Math.min(maxPercent, Number(next.replace(',', '.'))) : null;
        setText(n !== null && Number(next.replace(',', '.')) > maxPercent ? String(maxPercent) : next);
        const rate = n === null || Number.isNaN(n) ? null : Math.round(n * 100) / 10000;
        setSynced(rate);
        onChange(rate);
      }}
      className={`[&_input]:tabular-nums ${className ?? ''}`}
    />
  );
}
