"use client";

import { createListCollection } from "@ark-ui/react/collection";
import { Listbox } from "@ark-ui/react/listbox";
import { Popover } from "@ark-ui/react/popover";
import { Portal } from "@ark-ui/react/portal";
import { ChevronDownIcon, CheckIcon, SearchIcon, XIcon } from "@/components/icons";
import { useMemo, useRef, useState, type ReactNode } from "react";
import type { Category, Tag } from "@/domain/types";
import { cx } from "@/lib/cx";
import { normalizeText } from "@/lib/text";

type FilterOption = { value: string; label: string; /** Subcategory, shown indented. */ nested?: boolean };
export type FilterGroup = { label?: string; options: FilterOption[] };

/** A filter as plain text with a chevron; the dropdown has an "all" entry and optional groups. Several values can be picked. */
export function FilterMenu({ label, allLabel, groups, value, onChange, search = false }: { label: string; allLabel: string; groups: FilterGroup[]; value: string[]; onChange: (value: string[]) => void; search?: boolean }) {
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const shown = useMemo(() => {
    const target = normalizeText(term.trim());
    return groups.map((g) => ({ ...g, options: target ? g.options.filter((o) => normalizeText(o.label).includes(target)) : g.options })).filter((g) => g.options.length);
  }, [groups, term]);
  const collection = useMemo(() => createListCollection({ items: shown.flatMap((g) => g.options) }), [shown]);

  return (
    <Popover.Root
      open={open}
      onOpenChange={(d) => {
        setOpen(d.open);
        if (!d.open) setTerm("");
      }}
      positioning={{ placement: "bottom-start", gutter: 8 }}
      initialFocusEl={() => (search ? searchRef.current : listRef.current)}
      lazyMount
      unmountOnExit
    >
      <Popover.Trigger
        className={cx(
          "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-2 text-[13.5px] font-medium transition-colors hover:bg-surface sm:px-3 sm:text-[14.5px]",
          open && "bg-surface",
          value.length ? "text-ink" : "text-ink-muted hover:text-ink",
        )}
      >
        {label}
        {value.length ? (
          <span className="num rounded-full bg-accent px-1.5 text-[12.5px] leading-[17px] font-semibold text-on-accent">
            {value.length}
            <span className="sr-only"> {value.length === 1 ? "selecionado" : "selecionados"}</span>
          </span>
        ) : null}
        <ChevronDownIcon aria-hidden="true" className={cx("size-4 transition-transform", open && "rotate-180")} />
      </Popover.Trigger>
      <Portal>
        <Popover.Positioner>
          <Popover.Content className="w-60 rounded-2xl border border-line bg-surface-raised p-1.5 text-ink shadow-popover outline-none">
            <Listbox.Root collection={collection} selectionMode="multiple" value={value} onValueChange={(d) => onChange(d.value)} aria-label={label}>
              {search ? (
                <Listbox.Input
                  ref={searchRef}
                  value={term}
                  onChange={(e) => setTerm(e.currentTarget.value)}
                  placeholder="Buscar"
                  aria-label={`Buscar em ${label}`}
                  className="mb-1 h-9 w-full rounded-xl bg-surface-muted px-3 text-[14.5px] outline-none max-sm:text-base"
                />
              ) : null}
              <button
                type="button"
                onClick={() => onChange([])}
                className={cx("w-full rounded-xl px-3 py-2 text-left text-[14.5px] hover:bg-surface-muted", value.length ? "font-medium text-ink-muted" : "font-semibold text-accent-text")}
              >
                {allLabel}
              </button>
              <Listbox.Content ref={listRef} className="max-h-72 overflow-y-auto overscroll-contain outline-none">
                {shown.length ? null : <p className="px-3 py-4 text-[14px] text-ink-muted">Nada encontrado.</p>}
                {shown.map((group, i) => (
                  <Listbox.ItemGroup key={group.label ?? i} className={cx(i > 0 && "mt-1 border-t border-line pt-1")}>
                    {group.label ? <Listbox.ItemGroupLabel className="px-3 pt-2 pb-1 text-[13px] font-medium text-ink-subtle">{group.label}</Listbox.ItemGroupLabel> : null}
                    {group.options.map((option) => (
                      <Listbox.Item
                        key={option.value}
                        item={option}
                        className={cx("flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-[14.5px] font-medium outline-none data-[highlighted]:bg-surface-muted", option.nested && "pl-6 text-ink-muted")}
                      >
                        <Listbox.ItemText className="min-w-0 flex-1 truncate">{option.label}</Listbox.ItemText>
                        <Listbox.ItemIndicator>
                          <CheckIcon aria-hidden="true" className="size-[18px] text-accent-text" />
                        </Listbox.ItemIndicator>
                      </Listbox.Item>
                    ))}
                  </Listbox.ItemGroup>
                ))}
              </Listbox.Content>
            </Listbox.Root>
          </Popover.Content>
        </Popover.Positioner>
      </Portal>
    </Popover.Root>
  );
}

type FilterBarProps = {
  children: ReactNode;
  /** Something is filtered: shows "Limpar filtros". */
  active: boolean;
  onClear: () => void;
  search: string;
  /** Runs on Enter and when the field is closed; with `live`, on every key (lists filtered in the browser). */
  onSearch: (term: string) => void;
  live?: boolean;
};

/** Bar with the filters and the search button at its right. */
export function FilterBar({ children, active, onClear, search, onSearch, live = false }: FilterBarProps) {
  const [open, setOpen] = useState(Boolean(search));
  const [term, setTerm] = useState(search);
  const reset = () => {
    setOpen(false);
    setTerm("");
  };
  const close = () => {
    reset();
    if (search) onSearch("");
  };
  return (
    <form
      role="search"
      className="flex items-center gap-2 sm:gap-3 print:hidden"
      onSubmit={(e) => {
        e.preventDefault();
        onSearch(term.trim());
      }}
    >
      <div className="flex min-h-11 min-w-0 flex-1 flex-wrap items-center gap-y-1 rounded-xl bg-surface-muted px-1 py-1 sm:gap-x-1.5 sm:px-2">
        {children}
        {active ? (
          <button
            type="button"
            onClick={() => {
              reset();
              onClear();
            }}
            className="h-9 rounded-lg px-3 text-[13.5px] font-semibold text-accent-text hover:underline"
          >
            Limpar filtros
          </button>
        ) : null}
        {open ? (
          <input
            autoFocus
            type="text"
            enterKeyHint="search"
            value={term}
            onChange={(e) => {
              setTerm(e.target.value);
              if (live) onSearch(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") close();
            }}
            placeholder="Buscar lançamento"
            aria-label="Buscar lançamento"
            className="ml-auto h-9 w-full rounded-lg bg-surface px-3.5 text-[14.5px] text-ink max-sm:text-base sm:w-auto sm:max-w-60 sm:min-w-40 sm:flex-1"
          />
        ) : null}
      </div>
      <button
        type="button"
        onClick={() => (open ? close() : setOpen(true))}
        aria-label={open ? "Fechar busca" : "Buscar"}
        aria-expanded={open}
        className="grid size-11 shrink-0 place-items-center rounded-xl bg-surface-muted text-ink-muted transition-colors hover:text-ink"
      >
        {open ? <XIcon aria-hidden="true" className="size-5" /> : <SearchIcon aria-hidden="true" className="size-5" />}
      </button>
    </form>
  );
}

/** Categories of both kinds, each parent followed by its subcategories. */
export function categoryGroups(categories: Category[]): FilterGroup[] {
  const byName = (a: Category, b: Category) => a.name.localeCompare(b.name, "pt-BR");
  const group = (label: string, kind: Category["kind"]): FilterGroup => {
    const all = categories.filter((c) => c.kind === kind);
    const parents = all.filter((c) => !all.some((p) => p.id === c.parent_id)).sort(byName);
    const children = (parent: Category) =>
      all
        .filter((c) => c.parent_id === parent.id)
        .sort(byName)
        .map((c) => ({ value: String(c.id), label: c.name, nested: true }));
    return { label, options: parents.flatMap((p) => [{ value: String(p.id), label: p.name }, ...children(p)]) };
  };
  return [group("Despesas", "expense"), group("Receitas", "income")];
}

export const tagGroups = (tags: Tag[]): FilterGroup[] => [{ options: tags.map((t) => ({ value: String(t.id), label: t.name })) }];
