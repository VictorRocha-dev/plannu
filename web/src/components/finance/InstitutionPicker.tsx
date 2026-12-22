"use client";

import { ImageIcon, SearchIcon } from "@/components/icons";
import { memo, useDeferredValue, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { fieldBoxClasses } from "@/components/ui/fieldStyles";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { CATEGORY_COLORS } from "@/config/category-icons";
import { INSTITUTIONS, isCustomMark, type CustomMark, type Institution } from "@/config/institutions";
import { cx } from "@/lib/cx";
import { normalizeText } from "@/lib/text";
import { InstitutionMark } from "./InstitutionMark";

export type MarkValue = { institution: string | null; color: string | null };

const CUSTOM_LABELS: Record<CustomMark, string> = { bank: "Banco", carteira: "Carteira", cofrinho: "Cofrinho", card: "Cartão" };
const CUSTOM_FOR = { account: ["bank", "carteira", "cofrinho"], card: ["card", "carteira"] } as const satisfies Record<string, readonly CustomMark[]>;
const COLORS = ["101e4c", "a3c8ce", "f06424", ...CATEGORY_COLORS.filter((c) => c !== "101e4c")];

const bareHex = (hex: string) => hex.replace("#", "").toLowerCase();
const SEARCHABLE = INSTITUTIONS.map((institution) => ({ institution, text: normalizeText(institution.name) }));

const tileClasses = (active: boolean) =>
  cx("flex w-full flex-col items-center gap-2 rounded-2xl border px-1 py-2.5 text-center text-[13px] leading-tight focus-visible:-outline-offset-2", active ? "border-accent bg-accent-soft font-semibold text-ink" : "border-transparent text-ink-muted hover:bg-surface-muted hover:text-ink");

type Props = { value: MarkValue; onChange: (value: MarkValue) => void; name: string; kind: "account" | "card" };

/** Round button that shows the current icon of an account or card and opens "Selecione o ícone". */
export function InstitutionPicker({ value, onChange, name, kind }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex justify-center">
      <button type="button" onClick={() => setOpen(true)} className="group flex flex-col items-center gap-2.5 rounded-2xl px-4 py-2">
        {value.institution ? (
          <InstitutionMark institution={value.institution} color={value.color} name={name} size={68} />
        ) : (
          <span className="grid size-[68px] place-items-center rounded-full border border-line-strong bg-surface-muted text-ink-muted group-hover:border-ink-subtle group-hover:text-ink">
            <ImageIcon aria-hidden="true" className="size-7" />
          </span>
        )}
        <span className="text-[14px] font-medium text-ink-muted group-hover:text-ink">{value.institution ? "Trocar ícone" : "Selecione um ícone"}</span>
      </button>
      {open ? (
        <PickerDialog
          value={value}
          kind={kind}
          onClose={() => setOpen(false)}
          onPick={(v) => {
            onChange(v);
            setOpen(false);
          }}
        />
      ) : null}
    </div>
  );
}

function PickerDialog({ value, kind, onClose, onPick }: { value: MarkValue; kind: Props["kind"]; onClose: () => void; onPick: (value: MarkValue) => void }) {
  const [draft, setDraft] = useState(value);
  const [tab, setTab] = useState<"banks" | "custom">(isCustomMark(value.institution) ? "custom" : "banks");
  const [query, setQuery] = useState("");
  const term = normalizeText(useDeferredValue(query).trim());
  const color = bareHex(draft.color ?? COLORS[0]);
  const custom = isCustomMark(draft.institution) ? draft.institution : null;

  return (
    <Dialog
      open
      onClose={onClose}
      size="sm"
      noScroll
      title="Selecione o ícone"
      description={kind === "card" ? "Escolha o ícone que representa este cartão" : "Escolha o ícone que representa esta conta"}
      footer={
        <>
          <Button onClick={onClose}>Voltar</Button>
          <Button variant="primary" disabled={!draft.institution} onClick={() => onPick(draft)}>
            Selecionar ícone
          </Button>
        </>
      }
    >
      <SegmentedControl
        label="Tipo de ícone"
        fullWidth
        className="shrink-0"
        value={tab}
        onChange={setTab}
        options={[
          { value: "banks", label: "Instituições financeiras" },
          { value: "custom", label: "Ícones personalizados" },
        ]}
      />
      {tab === "banks" ? (
        <>
          <div className={fieldBoxClasses({ className: "mt-4 flex h-11 shrink-0 items-center gap-2.5 px-3.5" })}>
            <SearchIcon aria-hidden="true" className="size-5 text-ink-subtle" />
            <input aria-label="Pesquisar instituição" placeholder="Pesquisar" value={query} onChange={(e) => setQuery(e.target.value)} className="h-full min-w-0 flex-1 bg-transparent outline-none" />
          </div>
          <InstitutionGrid term={term} selected={draft.institution} onSelect={setDraft} />
        </>
      ) : (
        <div className="mt-4 h-[380px] overflow-y-auto overscroll-contain">
          <div className="flex justify-center gap-2">
            {CUSTOM_FOR[kind].map((key) => (
              <button key={key} type="button" aria-pressed={custom === key} onClick={() => setDraft({ institution: key, color })} className={cx(tileClasses(custom === key), "max-w-26")}>
                <InstitutionMark institution={key} color={color} name={CUSTOM_LABELS[key]} size={48} />
                {CUSTOM_LABELS[key]}
              </button>
            ))}
          </div>
          <div role="group" aria-label="Cor do ícone" className="mt-5 grid grid-cols-6 justify-items-center gap-3 p-1">
            {COLORS.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`Cor #${c}`}
                aria-pressed={color === c}
                onClick={() => setDraft({ institution: custom ?? CUSTOM_FOR[kind][0], color: c })}
                className={cx("size-9 rounded-full ring-offset-2 ring-offset-surface", color === c && "ring-2 ring-accent")}
                style={{ background: `#${c}` }}
              />
            ))}
          </div>
        </div>
      )}
    </Dialog>
  );
}

/** Memoized apart from the search box: typing stays instant while the list follows the deferred term. */
const InstitutionGrid = memo(function InstitutionGrid({ term, selected, onSelect }: { term: string; selected: string | null; onSelect: (value: MarkValue) => void }) {
  const found = term ? SEARCHABLE.filter((i) => i.text.includes(term)) : SEARCHABLE;
  return (
    <ul className="mt-3 grid h-[368px] auto-rows-min grid-cols-4 gap-1 overflow-y-auto overscroll-contain">
      {found.map(({ institution }) => (
        <InstitutionTile key={institution.id} institution={institution} active={selected === institution.id} onSelect={onSelect} />
      ))}
      {found.length === 0 ? <li className="col-span-full py-10 text-center text-[14px] text-ink-muted">Nenhuma instituição encontrada. Use um ícone personalizado.</li> : null}
    </ul>
  );
});

/** Off-screen tiles skip layout and paint (`content-visibility`). */
const InstitutionTile = memo(function InstitutionTile({ institution, active, onSelect }: { institution: Institution; active: boolean; onSelect: (value: MarkValue) => void }) {
  return (
    <li className="[contain-intrinsic-size:auto_104px] [content-visibility:auto]">
      <button type="button" aria-pressed={active} onClick={() => onSelect({ institution: institution.id, color: null })} className={tileClasses(active)}>
        <InstitutionMark institution={institution.id} name={institution.name} size={48} />
        <span className="line-clamp-2 [overflow-wrap:anywhere]">{institution.name}</span>
      </button>
    </li>
  );
});
