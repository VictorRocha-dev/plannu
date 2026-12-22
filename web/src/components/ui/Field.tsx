'use client';

import { SearchIcon, XIcon } from '@/components/icons';
import { useId, type InputHTMLAttributes, type ReactNode, type Ref, type TextareaHTMLAttributes } from 'react';

import { cx } from '../../lib/cx';
import { errorClasses, fieldBoxClasses, hintClasses, labelClasses } from './fieldStyles';

interface FieldShellProps {
  id: string;
  label: ReactNode;
  hint?: ReactNode;
  error?: string | null;
  /** Content aligned to the right of the label (copy button, counter). */
  aside?: ReactNode;
  className?: string;
  /** Hides the label visually (it stays available to screen readers). */
  hideLabel?: boolean;
  required?: boolean;
  children: ReactNode;
}

/** Label above, field, then the error or the hint. */
function FieldShell({ id, label, hint, error, aside, className, hideLabel, required, children }: FieldShellProps) {
  return (
    <div className={cx('flex min-w-0 flex-col gap-1.5', className)}>
      <div className={cx('flex min-h-6 items-center justify-between gap-2', hideLabel && !aside && 'sr-only')}>
        <label htmlFor={id} className={cx(labelClasses, hideLabel && 'sr-only')}>
          {label}
          {required ? <span aria-hidden="true" className="text-ink-subtle"> *</span> : null}
        </label>
        {aside}
      </div>
      {children}
      {error ? (
        <p id={`${id}-error`} className={errorClasses}>
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className={hintClasses}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function describedBy(id: string, hint: ReactNode, error?: string | null) {
  if (error) return `${id}-error`;
  return hint ? `${id}-hint` : undefined;
}

type Common = { label: ReactNode; hint?: ReactNode; error?: string | null; aside?: ReactNode; className?: string; hideLabel?: boolean };

interface TextFieldProps extends Common, Omit<InputHTMLAttributes<HTMLInputElement>, 'prefix'> {
  /** Fixed text before the value, like "R$". */
  prefix?: string;
  /** Content inside the field, on the right. */
  suffix?: ReactNode;
  mono?: boolean;
  ref?: Ref<HTMLInputElement>;
}

export function TextField({ label, hint, error, aside, className, hideLabel, id, prefix, suffix, mono, ...props }: TextFieldProps) {
  const fallbackId = useId();
  const fieldId = id ?? fallbackId;
  return (
    <FieldShell id={fieldId} label={label} hint={hint} error={error} aside={aside} className={className} hideLabel={hideLabel} required={props.required}>
      <div className="relative">
        {prefix ? (
          <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-[15px] text-ink-subtle">
            {prefix}
          </span>
        ) : null}
        <input
          id={fieldId}
          className={fieldBoxClasses({
            invalid: Boolean(error),
            className: cx('h-11 px-3.5 read-only:bg-surface-muted/60', prefix && 'pl-9', suffix ? 'pr-12' : undefined, mono && 'font-mono text-[13px] tracking-tight'),
          })}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(fieldId, hint, error)}
          {...props}
        />
        {suffix ? <span className="absolute inset-y-0 right-1.5 flex items-center">{suffix}</span> : null}
      </div>
    </FieldShell>
  );
}

export function TextAreaField({ label, hint, error, aside, className, hideLabel, id, ...props }: Common & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const fallbackId = useId();
  const fieldId = id ?? fallbackId;
  return (
    <FieldShell id={fieldId} label={label} hint={hint} error={error} aside={aside} className={className} hideLabel={hideLabel} required={props.required}>
      <textarea
        id={fieldId}
        className={fieldBoxClasses({ invalid: Boolean(error), className: 'min-h-24 resize-y px-3.5 py-3 leading-relaxed read-only:bg-surface-muted/60' })}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(fieldId, hint, error)}
        {...props}
      />
    </FieldShell>
  );
}

interface SearchInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value' | 'size'> {
  label: string;
  value: string;
  onChange: (value: string) => void;
  className?: string;
  /** Key hint shown while empty, e.g. "/". */
  shortcut?: string;
}

/** Search box with a magnifier and a clear button. */
export function SearchInput({ label, value, onChange, className, id, shortcut, ...props }: SearchInputProps) {
  const fallbackId = useId();
  const fieldId = id ?? fallbackId;
  return (
    <div className={cx('relative min-w-0', className)}>
      <label htmlFor={fieldId} className="sr-only">
        {label}
      </label>
      <SearchIcon aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-subtle" />
      <input
        id={fieldId}
        type="search"
        value={value}
        onChange={event => onChange(event.target.value)}
        className={fieldBoxClasses({ className: 'h-11 pr-8 pl-10 text-[14.5px] [&::-webkit-search-cancel-button]:hidden' })}
        {...props}
      />
      {value ? (
        <button
          type="button"
          aria-label="Limpar busca"
          onClick={() => onChange('')}
          className="absolute top-1/2 right-1.5 grid size-6 -translate-y-1/2 place-items-center rounded-md text-ink-subtle hover:bg-surface-muted hover:text-ink"
        >
          <XIcon aria-hidden="true" className="size-4" />
        </button>
      ) : shortcut ? (
        <kbd aria-hidden="true" className="pointer-events-none absolute top-1/2 right-2 grid h-5 min-w-5 -translate-y-1/2 place-items-center rounded border border-line px-1 font-sans text-[11px] text-ink-subtle">
          {shortcut}
        </kbd>
      ) : null}
    </div>
  );
}
