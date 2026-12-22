'use client';

import { createListCollection } from '@ark-ui/react/collection';
import { Listbox } from '@ark-ui/react/listbox';
import { Popover } from '@ark-ui/react/popover';
import { Portal } from '@ark-ui/react/portal';
import { ChevronDownIcon, CheckIcon, SearchIcon } from '@/components/icons';
import { useId, useMemo, useRef, useState, type ReactNode } from 'react';

import { cx } from '../../lib/cx';
import { normalizeText } from '../../lib/text';
import { describedBy } from './Field';
import { errorClasses, fieldBoxClasses, hintClasses, labelClasses, panelClasses } from './fieldStyles';
import { CheckMark } from './Marks';
import { ScrollArea } from './ScrollArea';

export interface SelectOption {
  value: string;
  label: string;
  /** Support line below the label. */
  description?: string;
  /** Leading visual (avatar, icon). */
  leading?: ReactNode;
  /** Small heading above the first option of each group (Combobox only). Options of a group come together. */
  group?: string;
  /** Subcategory: indented under its parent, without a bubble. */
  indent?: boolean;
  /** Name of the parent: the search finds the option by it too. */
  parent?: string;
  /** Visual of the parent, shown in the closed field when the option has none. */
  parentLeading?: ReactNode;
  disabled?: boolean;
}

/** Options whose text has the term, ignoring accents and case. */
export function filterOptions(options: SelectOption[], term: string): SelectOption[] {
  const target = normalizeText(term.trim());
  if (!target) return options;
  return options.filter(option => normalizeText(`${option.label} ${option.description ?? ''} ${option.parent ?? ''}`).includes(target));
}

interface BaseProps {
  label: string;
  /** Content right after the label (e.g. an InfoTip). */
  labelAside?: ReactNode;
  options: SelectOption[];
  /** Search box at the top of the list (combobox). Ignores accents and case. */
  search?: boolean;
  searchPlaceholder?: string;
  emptyText?: string;
  /**
   * field: same box as the text fields, label above, for forms.
   * filter: compact "Label: value" trigger for filter bars.
   */
  variant?: 'field' | 'filter';
  /** Trigger text when nothing is selected. */
  placeholder?: string;
  hint?: ReactNode;
  error?: string | null;
  disabled?: boolean;
  className?: string;
  /** Leading icon of the filter trigger. */
  icon?: ReactNode;
  /** Field variant: the label stays for screen readers only (selects inside table rows). */
  hideLabel?: boolean;
}

interface MenuProps extends BaseProps {
  multiple: boolean;
  value: string[];
  onChange: (value: string[]) => void;
}

/** "Figma" · "Figma, React" · "Figma, React, +3" */
function summarize(labels: string[]) {
  if (labels.length <= 2) return labels.join(', ');
  return `${labels.slice(0, 2).join(', ')}, +${labels.length - 2}`;
}

/** Popover + listbox (Ark UI) shared by the single and multiple selects. */
function SelectMenu({
  label,
  labelAside,
  options,
  multiple,
  value,
  onChange,
  search = false,
  searchPlaceholder = 'Buscar',
  emptyText = 'Nada encontrado.',
  variant = 'field',
  placeholder,
  hint,
  error,
  disabled,
  className,
  icon,
  hideLabel = false,
}: MenuProps) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const filtered = useMemo(() => (search ? filterOptions(options, term) : options), [options, search, term]);

  const collection = useMemo(
    () =>
      createListCollection({
        items: filtered,
        itemToValue: option => option.value,
        itemToString: option => option.label,
        isItemDisabled: option => Boolean(option.disabled),
      }),
    [filtered],
  );

  const selected = options.filter(option => value.includes(option.value));
  const summary = summarize(selected.map(option => option.label));

  const changeOpen = (next: boolean) => {
    setOpen(next);
    if (!next) setTerm('');
  };

  const change = (next: string[]) => {
    onChange(next);
    if (!multiple) changeOpen(false);
  };

  const trigger =
    variant === 'filter' ? (
      <Popover.Trigger
        disabled={disabled}
        aria-label={`${label}: ${summary || placeholder || 'nenhum'}`}
        className={cx(
          'group inline-flex h-9 max-w-full max-sm:h-10 items-center gap-1.5 rounded-lg border bg-surface px-3 text-[13px] text-ink transition-[border-color,box-shadow] outline-none focus-visible:ring-4 focus-visible:ring-accent/15 disabled:opacity-50',
          open ? 'border-accent ring-4 ring-accent/15' : selected.length && multiple ? 'border-accent/50' : 'border-line hover:border-line-strong',
        )}
      >
        {icon}
        <span className="shrink-0 text-ink-muted">{label}:</span>
        <span className="min-w-0 truncate font-medium">{summary || placeholder}</span>
        {multiple && selected.length ? (
          <span className="rounded-md bg-accent-soft px-1.5 text-[11px] leading-[18px] font-medium text-accent-text tabular-nums">{selected.length}</span>
        ) : null}
        <ChevronDownIcon aria-hidden="true" className={cx('size-[18px] shrink-0 text-ink-subtle transition-transform', open && 'rotate-180')} />
      </Popover.Trigger>
    ) : (
      <Popover.Trigger
        disabled={disabled}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, hint, error)}
        className={fieldBoxClasses({
          open,
          invalid: Boolean(error),
          className: 'flex h-11 items-center gap-2.5 px-3.5 text-left',
        })}
      >
        {!multiple && (selected[0]?.leading ?? selected[0]?.parentLeading) ? <span className="shrink-0">{selected[0].leading ?? selected[0].parentLeading}</span> : null}
        <span className={cx('min-w-0 flex-1 truncate', !summary && 'text-ink-subtle')}>{summary || placeholder || 'Selecione'}</span>
        <ChevronDownIcon aria-hidden="true" className={cx('size-5 shrink-0 text-ink-subtle transition-transform', open && 'rotate-180')} />
      </Popover.Trigger>
    );

  return (
    <div className={cx(variant === 'filter' ? 'inline-flex max-w-full' : 'flex min-w-0 flex-col gap-1.5', className)}>
      {variant === 'field' ? (
        <div className={cx('flex min-h-6 items-center', hideLabel && 'sr-only')}>
          <label htmlFor={id} className={labelClasses}>
            {label}
          </label>
          {labelAside}
        </div>
      ) : null}
      <Popover.Root
        ids={{ trigger: id }}
        open={open}
        onOpenChange={details => changeOpen(details.open)}
        positioning={{ placement: 'bottom-start', sameWidth: variant === 'field', gutter: 6 }}
        initialFocusEl={() => (search ? searchRef.current : listRef.current)}
        lazyMount
        unmountOnExit
      >
        {trigger}
        <Portal>
          <Popover.Positioner>
            <Popover.Content className={cx(panelClasses, variant === 'filter' && 'min-w-[16rem]')}>
              <Listbox.Root
                collection={collection}
                selectionMode={multiple ? 'multiple' : 'single'}
                value={value}
                onValueChange={details => change(details.value)}
                aria-label={label}
                className="flex min-h-0 flex-col"
              >
                {search ? (
                  <label className="flex h-11 shrink-0 items-center gap-2 border-b border-line px-3 text-sm">
                    <SearchIcon aria-hidden="true" className="size-[18px] text-ink-subtle" />
                    <Listbox.Input
                      ref={searchRef}
                      value={term}
                      onChange={event => setTerm(event.currentTarget.value)}
                      placeholder={searchPlaceholder}
                      className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-ink-subtle"
                    />
                  </label>
                ) : null}
                <ScrollArea maxHeight="18rem">
                  <Listbox.Content ref={listRef} className="p-1 outline-none">
                    {collection.items.length === 0 ? <p className="px-3 py-6 text-center text-[13px] text-ink-muted">{emptyText}</p> : null}
                    {collection.items.map(option => {
                      const checked = value.includes(option.value);
                      return (
                        <Listbox.Item
                          key={option.value}
                          item={option}
                          className="relative flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 outline-none data-[disabled]:cursor-not-allowed data-[disabled]:opacity-45 data-[highlighted]:bg-surface-muted"
                        >
                          {multiple ? <CheckMark checked={checked} /> : null}
                          {option.leading ? <span className="shrink-0">{option.leading}</span> : option.indent ? <span aria-hidden="true" className="w-6 shrink-0" /> : null}
                          <span className="min-w-0 flex-1">
                            <Listbox.ItemText className="block truncate text-sm leading-5 font-medium text-ink">{option.label}</Listbox.ItemText>
                            {option.description || (term && option.parent) ? <span className="block text-xs leading-[18px] text-ink-muted">{option.description ?? option.parent}</span> : null}
                          </span>
                          {!multiple && checked ? <CheckIcon aria-hidden="true" className="size-[18px] shrink-0 text-accent-text" /> : null}
                        </Listbox.Item>
                      );
                    })}
                  </Listbox.Content>
                </ScrollArea>
                {multiple ? (
                  <div className="flex shrink-0 items-center justify-between border-t border-line px-3 py-2 text-[13px]">
                    <span className="text-ink-muted tabular-nums">
                      {value.length} {value.length === 1 ? 'selecionada' : 'selecionadas'}
                    </span>
                    <span className="flex items-center gap-3">
                      <button type="button" onClick={() => onChange([])} className="font-medium text-ink-muted hover:text-ink">
                        Limpar
                      </button>
                      <button
                        type="button"
                        onClick={() => changeOpen(false)}
                        className="h-8 rounded-lg bg-accent px-3 font-semibold text-on-accent hover:bg-accent-hover"
                      >
                        Aplicar
                      </button>
                    </span>
                  </div>
                ) : null}
              </Listbox.Root>
            </Popover.Content>
          </Popover.Positioner>
        </Portal>
      </Popover.Root>
      {variant === 'field' && error ? (
        <p id={`${id}-error`} className={errorClasses}>
          {error}
        </p>
      ) : variant === 'field' && hint ? (
        <p id={`${id}-hint`} className={hintClasses}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}

interface SelectProps extends BaseProps {
  value: string;
  onChange: (value: string) => void;
}

/** Single-choice select (Ark UI popover + listbox). */
export function Select({ value, onChange, ...props }: SelectProps) {
  return (
    <SelectMenu
      {...props}
      multiple={false}
      value={value ? [value] : []}
      onChange={next => {
        const first = next[0];
        if (first !== undefined && first !== value) onChange(first);
      }}
    />
  );
}
