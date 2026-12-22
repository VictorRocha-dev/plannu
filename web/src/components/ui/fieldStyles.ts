import { cx } from '../../lib/cx';

// Shared classes of the form fields (inputs, text areas, select triggers, tags input).

/**
 * Field box: rounded-xl, soft focus ring. `open` keeps the ring while a popup is open.
 * Phones use 16 px text so iOS Safari does not zoom the page when a field gets focus.
 */
export const fieldBoxClasses = (options: { open?: boolean; invalid?: boolean; className?: string } = {}) =>
  cx(
    'w-full rounded-xl border bg-surface text-[15px] text-ink transition-[border-color,box-shadow] outline-none',
    'disabled:cursor-not-allowed disabled:opacity-60',
    options.invalid
      ? 'border-danger focus:ring-4 focus:ring-danger/15 focus-within:ring-4 focus-within:ring-danger/15'
      : options.open
        ? 'border-accent ring-4 ring-accent/15'
        : 'border-line hover:border-line-strong focus:border-accent focus:ring-4 focus:ring-accent/15 focus-visible:border-accent focus-visible:ring-4 focus-visible:ring-accent/15 focus-within:border-accent focus-within:ring-4 focus-within:ring-accent/15',
    options.className,
    'max-sm:text-base',
  );

export const labelClasses = 'text-[14px] font-medium text-ink';
export const hintClasses = 'text-[13px] leading-relaxed text-ink-muted';
export const errorClasses = 'text-[13px] font-medium text-danger';

/** Floating panel of selects, menus and popovers. */
export const panelClasses =
  'overflow-hidden rounded-2xl border border-line bg-surface text-ink shadow-popover outline-none data-[state=open]:animate-[yv-rise_.18s_cubic-bezier(.21,1.02,.73,1)]';
