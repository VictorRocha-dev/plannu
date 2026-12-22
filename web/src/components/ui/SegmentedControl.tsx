'use client';

import { SegmentGroup } from '@ark-ui/react/segment-group';
import type { ReactNode } from 'react';

import { cx } from '../../lib/cx';

interface SegmentOption<T extends string> {
  value: T;
  label: ReactNode;
  /** Accessible text when `label` is not plain text. */
  ariaLabel?: string;
  leading?: ReactNode;
  count?: number;
  disabled?: boolean;
}

interface SegmentedControlProps<T extends string> {
  label: string;
  options: SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  size?: 'sm' | 'md';
  className?: string;
  /** Stretches the options to fill the width. */
  fullWidth?: boolean;
}

/** Segmented control (Ark UI segment group, radio semantics) with a sliding indicator. */
export function SegmentedControl<T extends string>({ label, options, value, onChange, size = 'md', className, fullWidth }: SegmentedControlProps<T>) {
  return (
    <SegmentGroup.Root
      value={value}
      onValueChange={details => {
        if (details.value) onChange(details.value as T);
      }}
      aria-label={label}
      className={cx('relative inline-flex max-w-full items-stretch overflow-x-auto rounded-xl bg-surface-muted p-1 [scrollbar-width:none]', fullWidth && 'flex w-full', className)}
    >
      <SegmentGroup.Indicator className="top-(--top) left-(--left) h-(--height) w-(--width) rounded-lg bg-indicator shadow-soft transition-all duration-200 ease-[cubic-bezier(.21,1.02,.73,1)]" />
      {options.map(option => (
        <SegmentGroup.Item
          key={option.value}
          value={option.value}
          disabled={option.disabled}
          aria-label={option.ariaLabel}
          className={cx(
            'group relative z-10 inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-lg font-semibold whitespace-nowrap text-ink-muted transition-colors hover:text-ink data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50 data-[focus-visible]:outline-2 data-[focus-visible]:outline-focus data-[state=checked]:text-ink',
            size === 'sm' ? 'h-8 px-3 text-[13.5px] max-sm:h-10' : 'h-10 px-3.5 text-[14.5px]',
            fullWidth && 'flex-1',
          )}
        >
          {option.leading}
          <SegmentGroup.ItemText>{option.label}</SegmentGroup.ItemText>
          {option.count !== undefined ? (
            <span className="min-w-[18px] rounded-md bg-line px-1 text-center text-[11px] leading-[18px] text-ink-muted tabular-nums">
              {option.count}
            </span>
          ) : null}
          <SegmentGroup.ItemControl className="hidden" />
          <SegmentGroup.ItemHiddenInput />
        </SegmentGroup.Item>
      ))}
    </SegmentGroup.Root>
  );
}
