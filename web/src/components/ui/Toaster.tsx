'use client';

import { Toast, Toaster as ArkToaster, createToaster } from '@ark-ui/react/toast';
import { SUBSCRIPTION_REQUIRED_MESSAGE } from '@/features/billing/messages';
import { DEMO_READ_ONLY_MESSAGE } from '@/features/demo/messages';
import { CircleCheckIcon, InfoIcon, CircleAlertIcon, XIcon } from '@/components/icons';

import { cx } from '../../lib/cx';

/** App-wide toasts (Ark UI), top-right, three at a time. */
const toaster = createToaster({
  placement: 'top-end',
  overlap: true,
  gap: 12,
  max: 3,
  duration: 4500,
  offsets: '1rem',
});

/** Short feedback that does not need to stay on screen (copied, saved, removed). */
export const notify = {
  success: (title: string, description?: string) => toaster.create({ type: 'success', title, description }),
  // The demo's refusal opens an invitation (DemoBar), and an inactive plan opens its dialog (PlanInactiveGate), instead of an error.
  error: (title: string, description?: string) => (title === DEMO_READ_ONLY_MESSAGE || title === SUBSCRIPTION_REQUIRED_MESSAGE ? undefined : toaster.create({ type: 'error', title, description, duration: 6500 })),
  info: (title: string, description?: string) => toaster.create({ type: 'info', title, description }),
};

export function Toaster() {
  return (
    <ArkToaster toaster={toaster}>
      {toast => {
        const error = toast.type === 'error';
        const Icon = toast.type === 'success' ? CircleCheckIcon : error ? CircleAlertIcon : InfoIcon;
        return (
          <Toast.Root
            className={cx(
              'pointer-events-auto grid w-[min(380px,calc(100vw-2rem))] grid-cols-[auto_1fr_auto] gap-3 rounded-2xl border bg-surface p-4 text-ink shadow-popover',
              error ? 'border-danger/40' : 'border-line',
              toast.description ? 'items-start' : 'items-center',
            )}
          >
            <Icon
              aria-hidden="true"
             
              className={cx('size-5', toast.description ? 'mt-0.5' : '', error ? 'text-danger' : toast.type === 'success' ? 'text-success' : 'text-accent-text')}
            />
            <div className="min-w-0">
              <Toast.Title className="text-sm leading-5 font-semibold">{toast.title}</Toast.Title>
              {toast.description ? <Toast.Description className="mt-0.5 text-[13px] leading-5 text-ink-muted">{toast.description}</Toast.Description> : null}
            </div>
            <Toast.CloseTrigger
              aria-label="Fechar aviso"
              className="grid size-7 place-items-center rounded-lg text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink"
            >
              <XIcon aria-hidden="true" className="size-4" />
            </Toast.CloseTrigger>
          </Toast.Root>
        );
      }}
    </ArkToaster>
  );
}
