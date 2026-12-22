"use client";

import { Combobox as ArkCombobox, createListCollection } from "@ark-ui/react/combobox";
import { Portal } from "@ark-ui/react/portal";
import { ChevronDownIcon, CheckIcon } from "@/components/icons";
import { useMemo, useState } from "react";
import { cx } from "@/lib/cx";
import { errorClasses, fieldBoxClasses, hintClasses, labelClasses, panelClasses } from "./fieldStyles";
import { filterOptions, type SelectOption } from "./Select";

export const optionCollection = (items: SelectOption[]) => createListCollection({ items, itemToValue: (o) => o.value, itemToString: (o) => o.label, isItemDisabled: (o) => Boolean(o.disabled) });

/** Consecutive options of the same group. */
function groupOptions(options: SelectOption[]): { group: string | undefined; options: SelectOption[] }[] {
  const groups: { group: string | undefined; options: SelectOption[] }[] = [];
  for (const option of options) {
    const last = groups[groups.length - 1];
    if (last && last.group === option.group) last.options.push(option);
    else groups.push({ group: option.group, options: [option] });
  }
  return groups;
}

/** List right under a combobox field, at least as wide as it, with a check on the chosen options. */
export function ComboboxPanel({ items, emptyText = "Nada encontrado.", filtering = false }: { items: SelectOption[]; emptyText?: string; /** Shows the parent of the subcategories, which may be out of the filtered list. */ filtering?: boolean }) {
  return (
    <Portal>
      <ArkCombobox.Positioner>
        <ArkCombobox.Content className={cx(panelClasses, "yv-scroll max-h-72 w-max max-w-72 min-w-(--reference-width) overflow-y-auto overscroll-contain p-1.5")}>
          {items.length === 0 ? <p className="px-3 py-5 text-center text-[13px] text-ink-muted">{emptyText}</p> : null}
          {groupOptions(items).map(({ group, options }) => (
            <ArkCombobox.ItemGroup key={group ?? ""}>
              {group ? <ArkCombobox.ItemGroupLabel className="px-3 pt-2 pb-1 text-[12.5px] font-medium text-ink-muted">{group}</ArkCombobox.ItemGroupLabel> : null}
              {options.map((option) => (
                <ArkCombobox.Item
                  key={option.value}
                  item={option}
                  className="flex min-h-10 cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-1.5 outline-none data-[disabled]:opacity-45 data-[highlighted]:bg-surface-muted max-sm:min-h-11"
                >
                  {option.leading ? <span className="shrink-0">{option.leading}</span> : option.indent ? <span aria-hidden="true" className="w-6 shrink-0" /> : null}
                  <span className="min-w-0 flex-1">
                    <ArkCombobox.ItemText className="block truncate text-[14px] text-ink">{option.label}</ArkCombobox.ItemText>
                    {filtering && option.parent ? <span className="block truncate text-[12.5px] text-ink-muted">{option.parent}</span> : null}
                  </span>
                  <ArkCombobox.ItemIndicator className="shrink-0 text-accent-text">
                    <CheckIcon aria-hidden="true" className="size-[18px]" />
                  </ArkCombobox.ItemIndicator>
                </ArkCombobox.Item>
              ))}
            </ArkCombobox.ItemGroup>
          ))}
        </ArkCombobox.Content>
      </ArkCombobox.Positioner>
    </Portal>
  );
}

type ComboboxProps = {
  label: string;
  options: SelectOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  emptyText?: string;
  /** Erasing the text clears the choice; otherwise leaving the field brings the text back. */
  clearable?: boolean;
  /** Edge of the field a wider list lines up with: "end" for fields in the right column. */
  align?: "start" | "end";
  hint?: string;
  error?: string | null;
  disabled?: boolean;
};

/** Single choice typed in the field itself: a click selects the text and opens the list, typing filters it. */
export function Combobox({ label, options, value, onChange, placeholder, emptyText, clearable, align = "start", hint, error, disabled }: ComboboxProps) {
  const [open, setOpen] = useState(false);
  /** Text being typed; null while the field shows the chosen option. */
  const [term, setTerm] = useState<string | null>(null);
  const items = useMemo(() => filterOptions(options, term ?? ""), [options, term]);
  const collection = useMemo(() => optionCollection(items), [items]);
  const selected = options.find((o) => o.value === value);
  const mark = term ? null : (selected?.leading ?? selected?.parentLeading);

  return (
    <ArkCombobox.Root
      className="flex min-w-0 flex-col gap-1.5"
      collection={collection}
      value={selected ? [value] : []}
      onValueChange={(d) => {
        const next = d.value[0];
        setTerm(null);
        if (next && next !== value) onChange(next);
      }}
      inputValue={term ?? selected?.label ?? ""}
      onInputValueChange={(d) => {
        if (d.reason !== "input-change") return;
        setTerm(d.inputValue);
        if (!d.inputValue && clearable && value) onChange("");
      }}
      onOpenChange={(d) => {
        setOpen(d.open);
        if (!d.open) setTerm(null);
      }}
      openOnClick
      inputBehavior="autohighlight"
      positioning={{ placement: `bottom-${align}`, sameWidth: false, gutter: 4 }}
      disabled={disabled}
      invalid={Boolean(error)}
      lazyMount
      unmountOnExit
    >
      <ArkCombobox.Label className={cx(labelClasses, "flex min-h-6 items-center")}>{label}</ArkCombobox.Label>
      <ArkCombobox.Control className={fieldBoxClasses({ open, invalid: Boolean(error), className: "flex h-11 items-center gap-2 pr-3 pl-3.5" })}>
        {mark ? <span className="shrink-0">{mark}</span> : null}
        <ArkCombobox.Input placeholder={placeholder} onClick={(e) => !open && e.currentTarget.select()} className="h-full min-w-0 flex-1 truncate bg-transparent outline-none placeholder:text-ink-subtle" />
        <ArkCombobox.Trigger tabIndex={-1} aria-label={`Abrir ${label}`} className="shrink-0 text-ink-subtle">
          <ChevronDownIcon aria-hidden="true" className={cx("size-[18px] transition-transform", open && "rotate-180")} />
        </ArkCombobox.Trigger>
      </ArkCombobox.Control>
      <ComboboxPanel items={items} emptyText={emptyText} filtering={Boolean(term)} />
      {error ? <p className={errorClasses}>{error}</p> : hint ? <p className={hintClasses}>{hint}</p> : null}
    </ArkCombobox.Root>
  );
}
