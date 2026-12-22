'use client';

import { useId, type ReactNode } from 'react';

import { cx } from '../../lib/cx';

interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
  className?: string;
  /** `end` puts the label after the toggle, as in the page headers. */
  labelSide?: 'start' | 'end';
  size?: 'sm' | 'md';
}

/** Toggle that applies immediately (no save button). Native checkbox with role="switch". */
export function Switch({ checked, onChange, label, description, disabled, className, labelSide = 'start', size = 'md' }: SwitchProps) {
  const id = useId();
  return (
    <label htmlFor={id} className={cx('flex cursor-pointer', labelSide === 'end' ? 'flex-row-reverse items-center justify-end gap-2.5' : 'items-start justify-between gap-4', disabled && 'cursor-not-allowed', className)}>
      <span className="min-w-0">
        <span className={cx('block font-medium text-ink', size === 'sm' ? 'text-[13px]' : 'text-sm')}>{label}</span>
        {description ? (
          <span id={`${id}-description`} className="mt-0.5 block text-[13px] leading-relaxed text-ink-muted">
            {description}
          </span>
        ) : null}
      </span>
      <span className={cx('relative inline-flex shrink-0', labelSide === 'start' && 'mt-0.5')}>
        <input
          id={id}
          type="checkbox"
          role="switch"
          checked={checked}
          disabled={disabled}
          aria-describedby={description ? `${id}-description` : undefined}
          onChange={event => onChange(event.target.checked)}
          className="peer absolute inset-0 z-10 m-0 cursor-pointer opacity-0 disabled:cursor-not-allowed"
        />
        <span className={cx(
            'pointer-events-none rounded-full bg-line-strong transition-colors duration-200 peer-checked:bg-accent peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus peer-disabled:opacity-50 [&>span]:translate-x-0.5',
            size === 'sm' ? 'h-5 w-[34px] peer-checked:[&>span]:translate-x-4' : 'h-6 w-10 peer-checked:[&>span]:translate-x-[18px]',
          )}>
          <span className={cx('mt-0.5 block rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,.25)] transition-transform duration-200 ease-[cubic-bezier(.34,1.56,.64,1)]', size === 'sm' ? 'size-4' : 'size-5')} />
        </span>
      </span>
    </label>
  );
}
