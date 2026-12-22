"use client";

import { Combobox } from "@ark-ui/react/combobox";
import { SearchIcon, PlusIcon, TagIcon } from "@/components/icons";
import { useMemo, useState } from "react";
import { ComboboxPanel, optionCollection } from "@/components/ui/Combobox";
import { Chip } from "@/components/ui/Chip";
import { fieldBoxClasses } from "@/components/ui/fieldStyles";
import { filterOptions, type SelectOption } from "@/components/ui/Select";
import type { Tag } from "@/domain/types";
import { newTagName, newTagValue, tagToCreate } from "./tag-values";

const tagIcon = <TagIcon aria-hidden="true" className="size-[18px] text-ink-muted" />;

/** "Pesquisar tags": the list opens on focus, chosen tags become chips, and a name that does not exist can be created. */
export function TagsField({ tags, value, onChange, autoFocus }: { tags: Tag[]; /** Tag ids, or `newTagValue(name)`. */ value: string[]; onChange: (value: string[]) => void; autoFocus?: boolean }) {
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState("");

  const items = useMemo(() => {
    const typed = value.map((v) => ({ value: v, name: newTagName(v) })).filter((t): t is { value: string; name: string } => t.name !== null);
    const all: SelectOption[] = [...tags.map((t) => ({ value: String(t.id), label: t.name, leading: tagIcon })), ...typed.map((t) => ({ value: t.value, label: t.name, leading: tagIcon }))];
    const name = tagToCreate(term, all.map((o) => o.label));
    const found = filterOptions(all, term);
    return name ? [...found, { value: newTagValue(name), label: `Criar tag “${name}”`, leading: <PlusIcon aria-hidden="true" className="size-[18px] text-accent-text" /> }] : found;
  }, [tags, value, term]);
  const collection = useMemo(() => optionCollection(items), [items]);
  const nameOf = (v: string) => newTagName(v) ?? tags.find((t) => String(t.id) === v)?.name ?? "Tag";

  return (
    <div className="flex flex-col gap-2.5">
      <Combobox.Root
        multiple
        collection={collection}
        value={value}
        onValueChange={(d) => {
          onChange(d.value);
          setTerm("");
        }}
        inputValue={term}
        onInputValueChange={(d) => setTerm(d.inputValue)}
        open={open}
        onOpenChange={(d) => setOpen(d.open)}
        openOnClick
        inputBehavior="autohighlight"
        positioning={{ placement: "bottom-start", sameWidth: false, gutter: 4 }}
        lazyMount
        unmountOnExit
      >
        <Combobox.Label className="sr-only">Pesquisar tags</Combobox.Label>
        <Combobox.Control className={fieldBoxClasses({ open, className: "flex h-11 items-center gap-2.5 px-3.5" })}>
          <SearchIcon aria-hidden="true" className="size-[18px] shrink-0 text-ink-subtle" />
          <Combobox.Input placeholder="Pesquisar tags" autoFocus={autoFocus} onFocus={() => setOpen(true)} className="h-full min-w-0 flex-1 bg-transparent outline-none placeholder:text-ink-subtle" />
        </Combobox.Control>
        <ComboboxPanel items={items} emptyText="Digite o nome da primeira tag." />
      </Combobox.Root>
      {value.length ? (
        <ul aria-label="Tags escolhidas" className="flex flex-wrap gap-1.5">
          {value.map((v) => (
            <li key={v} className="max-w-full">
              <Chip active removable aria-label={`Remover tag ${nameOf(v)}`} onClick={() => onChange(value.filter((x) => x !== v))}>
                {nameOf(v)}
              </Chip>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
