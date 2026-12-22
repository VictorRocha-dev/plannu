'use client';

import { forwardRef, type ButtonHTMLAttributes } from 'react';

import { cx } from '../../lib/cx';
import { Tooltip } from './Tooltip';
import type { IconComponent } from './types';

interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label' | 'children'> {
  /** Accessible name and tooltip. */
  label: string;
  icon: IconComponent;
  size?: 'sm' | 'md';
  tone?: 'default' | 'onNav' | 'danger';
  /** Hides the tooltip (e.g. when the same text is visible next to it). */
  noTooltip?: boolean;
}

const TONES = {
  default: 'text-ink-muted hover:bg-surface-muted hover:text-ink',
  onNav: 'text-nav-muted hover:bg-nav-hover hover:text-nav-text',
  danger: 'text-ink-muted hover:bg-danger-soft hover:text-danger',
};

const IconButtonBase = forwardRef<HTMLButtonElement, Omit<IconButtonProps, 'noTooltip'>>(function IconButtonBase(
  { label, icon: Icon, size = 'md', tone = 'default', className, type = 'button', ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      className={cx(
        'inline-grid shrink-0 place-items-center rounded-lg transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:pointer-events-none disabled:opacity-45',
        // Phones get a 40 px tap target; desktop keeps the smaller size.
        size === 'sm' ? 'size-9 max-sm:size-10' : 'size-10',
        TONES[tone],
        className,
      )}
      {...props}
    >
      <Icon aria-hidden="true" className={size === 'sm' ? 'size-5' : 'size-[22px]'} />
    </button>
  );
});

/** Square button with an icon only, with a tooltip. */
export function IconButton({ noTooltip, ...props }: IconButtonProps) {
  return (
    <Tooltip content={props.label} disabled={noTooltip}>
      <IconButtonBase {...props} />
    </Tooltip>
  );
}
