import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react';

import { cx } from '../../lib/cx';
import { Spinner } from './Spinner';
import type { IconComponent } from './types';

/**
 * primary: the main action of the screen. secondary: supporting actions.
 * soft: tinted "add" actions inside panels. ghost: discreet actions in bars and cards.
 * danger / dangerSoft / dangerOutline: destructive actions.
 */
export type ButtonVariant = 'primary' | 'secondary' | 'soft' | 'ghost' | 'danger' | 'dangerSoft' | 'dangerOutline';
export type ButtonSize = 'sm' | 'md' | 'lg';

const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-accent text-on-accent hover:bg-accent-hover',
  secondary: 'border border-line bg-surface text-ink hover:border-line-strong hover:bg-surface-muted',
  soft: 'bg-accent-soft text-accent-text hover:brightness-[.97] dark:hover:brightness-115',
  ghost: 'text-ink hover:bg-surface-muted',
  danger: 'bg-danger text-white dark:text-[#2a0a12] hover:brightness-95',
  dangerSoft: 'bg-danger-soft text-danger hover:brightness-[.97]',
  dangerOutline: 'border border-line bg-surface text-danger hover:border-danger/40 hover:bg-danger-soft',
};

const SIZES: Record<ButtonSize, { box: string; icon: string; square: string }> = {
  sm: { box: 'h-9 gap-1.5 rounded-lg px-3.5 text-[13.5px] max-sm:h-10', icon: 'size-[18px]', square: 'w-9 px-0 max-sm:w-10' },
  md: { box: 'h-11 gap-2 rounded-xl px-4.5 text-[14.5px]', icon: 'size-5', square: 'w-11 px-0' },
  lg: { box: 'h-12 gap-2 rounded-xl px-6 text-[15px]', icon: 'size-5', square: 'w-12 px-0' },
};

export function buttonClasses(variant: ButtonVariant = 'secondary', size: ButtonSize = 'md', className?: string) {
  return cx(
    'relative inline-flex shrink-0 items-center justify-center font-semibold whitespace-nowrap transition-[background-color,border-color,color,filter] duration-150',
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:pointer-events-none disabled:opacity-50',
    VARIANTS[variant],
    SIZES[size].box,
    className,
  );
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  /** Icon before the label. */
  icon?: IconComponent;
  /** Icon after the label (e.g. an arrow). */
  iconEnd?: IconComponent;
  children?: ReactNode;
  ref?: Ref<HTMLButtonElement>;
}

/** Keeps its width while loading: the label is hidden and a spinner takes its place. */
export function Button({
  variant = 'secondary',
  size = 'md',
  loading = false,
  icon: Icon,
  iconEnd: IconEnd,
  className,
  children,
  disabled,
  type = 'button',
  ref,
  ...props
}: ButtonProps) {
  const iconClass = SIZES[size].icon;
  return (
    <button
      ref={ref}
      type={type}
      className={buttonClasses(variant, size, cx(!children && SIZES[size].square, loading && 'cursor-wait', className))}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      <span className={cx('inline-flex items-center gap-[inherit]', loading && 'invisible')}>
        {Icon ? <Icon aria-hidden="true" className={iconClass} /> : null}
        {children}
        {IconEnd ? <IconEnd aria-hidden="true" className={iconClass} /> : null}
      </span>
      {loading ? (
        <span className="absolute inset-0 grid place-items-center">
          <Spinner />
        </span>
      ) : null}
    </button>
  );
}
