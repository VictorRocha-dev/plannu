import type { ReactNode } from 'react';

import { cx } from '../../lib/cx';
import { Yel } from '../brand/Yel';
import type { IconComponent } from './types';

interface EmptyStateProps {
  icon?: IconComponent;
  /** Accepted for callers; the empty state has a single quiet look. */
  variant?: 'radar' | 'stack';
  /** Shows Yel (attentive) instead of the icon. Use sparingly: main empty states only. */
  mascot?: boolean;
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  compact?: boolean;
  className?: string;
}

/** Empty list: says what shows up there and how to start. */
export function EmptyState({ icon: Icon, mascot = false, title, description, action, compact = false, className }: EmptyStateProps) {
  return (
    <div className={cx('flex flex-col items-center justify-center text-center', compact ? 'gap-1 px-3 py-8' : 'gap-1.5 px-6 py-14', className)}>
      {mascot ? (
        <Yel pose="attentive" size={compact ? 56 : 84} className="mb-4" />
      ) : Icon ? (
        <Icon aria-hidden="true" className={cx('mb-2 text-ink-subtle', compact ? 'size-5' : 'size-6')} />
      ) : null}
      <p className={cx('font-semibold tracking-[-0.01em] text-ink', compact ? 'text-[14.5px]' : 'text-[17px]')}>{title}</p>
      {description ? <p className={cx('max-w-sm text-ink-muted', compact ? 'text-[13.5px] leading-relaxed' : 'text-[14.5px] leading-relaxed')}>{description}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}
