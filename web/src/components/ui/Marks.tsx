import { cx } from '../../lib/cx';

// Drawn checkbox and radio marks for option lists (the option element carries the semantics).

/** Square checkbox mark with an animated check. */
export function CheckMark({ checked, className }: { checked: boolean; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cx(
        'grid size-[18px] shrink-0 place-items-center rounded-[5px] border-[1.5px] transition-[background-color,border-color] duration-200',
        checked ? 'border-accent bg-accent' : 'border-line-strong bg-surface',
        className,
      )}
    >
      <svg viewBox="0 0 20 20" fill="none" className="size-3.5">
        <path
          d="m4.5 10 3.5 3.5 7.5-7"
          stroke="currentColor"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="text-on-accent transition-[stroke-dashoffset] duration-200 ease-out"
          style={{ strokeDasharray: 18, strokeDashoffset: checked ? 0 : 18 }}
        />
      </svg>
    </span>
  );
}

/** Round radio mark with an animated dot. */
export function RadioMark({ checked, className }: { checked: boolean; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cx(
        'grid size-[18px] shrink-0 place-items-center rounded-full border-[1.5px] bg-surface transition-colors duration-200',
        checked ? 'border-accent' : 'border-line-strong',
        className,
      )}
    >
      <span className={cx('size-2 rounded-full bg-accent transition-transform duration-200 ease-[cubic-bezier(.34,1.56,.64,1)]', checked ? 'scale-100' : 'scale-0')} />
    </span>
  );
}
