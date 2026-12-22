import { CheckIcon, XIcon } from '@/components/icons';
import type { ButtonHTMLAttributes, ReactNode } from 'react';

import { cx } from '../../lib/cx';

interface ChipProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  active?: boolean;
  /** Shows an X to remove an applied filter. */
  removable?: boolean;
  count?: number;
  children: ReactNode;
}

/** Toggle chip for quick filters and multi-choice lists (categories). */
export function Chip({ active = false, removable, count, children, className, type = 'button', ...props }: ChipProps) {
  return (
    <button
      type={type}
      aria-pressed={removable ? undefined : active}
      className={cx(
        'inline-flex h-9 max-w-full items-center gap-1.5 rounded-lg border px-3 text-[14px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:opacity-50',
        active ? 'border-accent bg-accent-soft text-accent-text' : 'border-line bg-surface text-ink hover:border-line-strong',
        className,
      )}
      {...props}
    >
      {active && !removable ? <CheckIcon aria-hidden="true" className="size-3.5 shrink-0" /> : null}
      <span className="truncate">{children}</span>
      {count !== undefined ? (
        <span className={cx('rounded-md px-1.5 text-[11px] font-semibold tabular-nums', 'bg-surface-muted text-ink-muted')}>
          {count}
        </span>
      ) : null}
      {removable ? <XIcon aria-hidden="true" className="size-3.5 shrink-0 opacity-70" /> : null}
    </button>
  );
}

const TAG_TONES = {
  neutral: 'bg-surface-muted text-ink-muted',
  accent: 'bg-accent-soft text-accent-text',
  danger: 'bg-danger-soft text-danger',
  success: 'bg-success-soft text-success',
  signal: 'bg-signal-soft text-signal-text',
};

/** Read-only tag (job skills, portfolio tags, profile terms). `highlight` marks a term that matched the triage. */
export function Tag({
  children,
  highlight = false,
  tone,
  mono = false,
  className,
}: {
  children: ReactNode;
  highlight?: boolean;
  tone?: keyof typeof TAG_TONES;
  /** Slugs and keys, in the mono font. */
  mono?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cx(
        'inline-flex h-7 max-w-full items-center rounded-lg px-2.5 text-[13px] whitespace-nowrap',
        mono ? 'font-mono' : 'font-semibold',
        TAG_TONES[tone ?? (highlight ? 'accent' : 'neutral')],
        className,
      )}
    >
      <span className="truncate">{children}</span>
    </span>
  );
}
