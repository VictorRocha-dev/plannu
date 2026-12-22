'use client';

import { Dialog as ArkDialog } from '@ark-ui/react/dialog';
import { Portal } from '@ark-ui/react/portal';
import { XIcon } from '@/components/icons';
import { useEffect, useEffectEvent, type ReactNode, type RefObject } from 'react';

import { cx } from '../../lib/cx';
import type { IconComponent } from './types';
import { useWriteAccess } from './WriteAccess';

type DialogTone = 'accent' | 'danger' | 'success' | 'signal';

const ICON_TONES: Record<DialogTone, string> = {
  accent: 'bg-accent-soft text-accent-text ring-accent/5',
  danger: 'bg-danger-soft text-danger ring-danger/5',
  success: 'bg-success-soft text-success ring-success/5',
  signal: 'bg-signal-soft text-signal-text ring-signal/10',
};

const CENTER_SIZES = { sm: 'sm:max-w-[30rem]', md: 'sm:max-w-[34rem]', lg: 'sm:max-w-[44rem]' };
/** A short list reads better in the narrow drawer; the default stays wide. */
const SIDE_SIZES = { sm: 'sm:max-w-[30rem]', md: 'sm:max-w-[46rem]', lg: 'sm:max-w-[46rem]' };

interface DialogProps {
  open: boolean;
  /** Esc, click outside and the close button. The parent decides whether to close. */
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  /**
   * center: forms and confirmations (bottom sheet on phones).
   * side: right drawer for details (full screen on phones).
   * fullscreen: guided flows (first-run guide).
   */
  variant?: 'center' | 'side' | 'fullscreen';
  /** Width: of the centered dialog, or of the side drawer (`sm` narrow, otherwise wide). */
  size?: 'sm' | 'md' | 'lg';
  /** Icon at the top (confirmations). */
  icon?: IconComponent;
  tone?: DialogTone;
  /** Side drawer: replaces the default header (render `DialogTitle` inside it). */
  header?: ReactNode;
  /** The body does not scroll; the content handles its own scroll. */
  noScroll?: boolean;
  initialFocus?: RefObject<HTMLElement | null>;
  /** Role "alertdialog" for confirmations. */
  alert?: boolean;
  hideClose?: boolean;
  /** A form that adds or changes data: while the plan is inactive it does not open, the invitation to activate it does. */
  writes?: boolean;
}

function CloseButton({ className }: { className?: string }) {
  return (
    <ArkDialog.CloseTrigger
      aria-label="Fechar"
      className={cx(
        'grid size-8 place-items-center rounded-lg max-sm:size-10 text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-focus',
        className,
      )}
    >
      <XIcon aria-hidden="true" className="size-5" />
    </ArkDialog.CloseTrigger>
  );
}

/** Ark UI dialog: focus trap, Esc, click outside, nested layers and scroll lock. */
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  variant = 'center',
  size = 'md',
  icon: Icon,
  tone = 'accent',
  header,
  noScroll = false,
  initialFocus,
  alert = false,
  hideClose = false,
  writes = false,
}: DialogProps) {
  const access = useWriteAccess();
  const blocked = writes && access.readOnly;
  const refuse = useEffectEvent(() => {
    access.invite();
    onClose();
  });
  useEffect(() => {
    if (blocked && open) refuse();
  }, [blocked, open]);
  if (blocked) return null;
  const backdrop = (
    <ArkDialog.Backdrop className="fixed inset-0 z-50 bg-[var(--yv-overlay)] backdrop-blur-[2px] data-[state=open]:animate-[yv-fade_.2s_ease]" />
  );

  const body = (padding: string) =>
    children ? (
      noScroll ? (
        <div className={cx('flex min-h-0 flex-1 flex-col', padding)}>{children}</div>
      ) : (
        // A plain scrolling box: the Ark scroll area lost its height inside a max-height dialog when the content
        // grew (e.g. expanding categories), leaving a blank body.
        <div className={cx('min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-width:thin]', padding)}>{children}</div>
      )
    ) : null;

  return (
    <ArkDialog.Root
      open={open}
      onOpenChange={details => {
        if (!details.open) onClose();
      }}
      role={alert ? 'alertdialog' : 'dialog'}
      initialFocusEl={initialFocus ? () => initialFocus.current : undefined}
      lazyMount
      unmountOnExit
    >
      <Portal>
        {backdrop}
        {variant === 'side' ? (
          <ArkDialog.Positioner className="fixed inset-0 z-50 flex justify-end sm:p-2">
            <ArkDialog.Content className={cx('relative flex h-full w-full flex-col overflow-clip bg-surface text-ink shadow-overlay outline-none data-[state=open]:animate-[yv-side_.3s_cubic-bezier(.21,1.02,.73,1)] sm:rounded-2xl sm:border sm:border-line', SIDE_SIZES[size])}>
              {header ?? (
                <div className="flex items-start gap-3 px-6 pt-5 pb-4 max-sm:pt-[max(1.25rem,env(safe-area-inset-top,0px))]">
                  <div className="min-w-0 flex-1">
                    <ArkDialog.Title className="text-xl font-semibold tracking-tight">{title}</ArkDialog.Title>
                    {description ? <ArkDialog.Description className="mt-1 text-sm text-ink-muted">{description}</ArkDialog.Description> : null}
                  </div>
                  {hideClose ? null : <CloseButton className="-mr-2" />}
                </div>
              )}
              <div className="flex min-h-0 flex-1 flex-col border-t border-line">{body('px-6 py-6')}</div>
              {footer ? <div className="shrink-0 border-t border-line bg-page/70 px-6 py-3.5 max-sm:pb-[max(0.875rem,env(safe-area-inset-bottom,0px))]">{footer}</div> : null}
            </ArkDialog.Content>
          </ArkDialog.Positioner>
        ) : variant === 'fullscreen' ? (
          <ArkDialog.Positioner className="fixed inset-0 z-50 flex">
            <ArkDialog.Content className="relative flex h-full w-full flex-col overflow-hidden bg-page text-ink outline-none data-[state=open]:animate-[yv-fade_.25s_ease]">
              {children}
            </ArkDialog.Content>
          </ArkDialog.Positioner>
        ) : (
          <ArkDialog.Positioner className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
            <ArkDialog.Content
              className={cx(
                'relative flex max-h-[88dvh] w-full flex-col overflow-clip rounded-t-3xl border border-b-0 border-line bg-surface text-ink shadow-overlay outline-none',
                'data-[state=open]:animate-[yv-sheet_.3s_cubic-bezier(.21,1.02,.73,1)] sm:max-h-[85dvh] sm:rounded-2xl sm:border-b sm:data-[state=open]:animate-[yv-dialog_.24s_cubic-bezier(.21,1.02,.73,1)]',
                CENTER_SIZES[size],
              )}
            >
              <span aria-hidden="true" className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-line-strong sm:hidden" />
              <div className="flex shrink-0 items-start gap-3 px-6 pt-4 pb-2 sm:pt-6">
                <div className="min-w-0 flex-1">
                  {Icon ? (
                    <span className={cx('mb-4 grid size-10 place-items-center rounded-full', ICON_TONES[tone])}>
                      <Icon aria-hidden="true" className="size-6" />
                    </span>
                  ) : null}
                  <ArkDialog.Title className="text-lg leading-tight font-semibold tracking-tight">{title}</ArkDialog.Title>
                  {description ? <ArkDialog.Description className="mt-2 text-sm leading-relaxed text-ink-muted">{description}</ArkDialog.Description> : null}
                </div>
                {hideClose ? null : <CloseButton className="-mt-1 -mr-2" />}
              </div>
              {/* Inner padding keeps focus rings and field shadows from being clipped by the scroll. */}
              {body(cx('px-6 pt-3 pb-6', !footer && 'max-sm:pb-[max(1.5rem,calc(env(safe-area-inset-bottom,0px)+0.75rem))]'))}
              {footer ? <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 px-6 pt-3 pb-6 max-sm:pb-[max(1rem,env(safe-area-inset-bottom))]">{footer}</div> : null}
            </ArkDialog.Content>
          </ArkDialog.Positioner>
        )}
      </Portal>
    </ArkDialog.Root>
  );
}
