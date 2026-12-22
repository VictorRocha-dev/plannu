import { useEffect, useId, useRef, useState } from "react";
import { FREE_ICON, FREE_NAME, PartMark } from "@/components/finance/PartMark";
import { PencilIcon, PlusIcon } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { CheckMark } from "@/components/ui/Marks";
import { cx } from "@/lib/cx";
import { activeParts, nameError, newPart, presetOf, putPart, removePart, togglePart, type PartDraft, type StepProps } from "./draft";
import { PartDialog } from "./PartDialog";

/** The ready-made parts, the ones of the user, and "Livre", which is always there. */
export function PartsStep({ draft, onChange }: StepProps) {
  const [edited, setEdited] = useState<PartDraft | null>(null);
  const addRef = useRef<HTMLButtonElement>(null);
  const removed = useRef(false);

  // The button that opened the dialog is gone with the part, so the focus goes to the next one at hand.
  useEffect(() => {
    if (edited || !removed.current) return;
    removed.current = false;
    addRef.current?.focus({ preventScroll: true });
  }, [edited]);

  return (
    <>
      <p className="text-[15px] leading-relaxed text-ink-muted">Deixe marcadas as partes que combinam com você. Crie quantas quiser.</p>
      <div>
        <ul aria-label="Partes do orçamento" className="divide-y divide-line overflow-hidden rounded-2xl border border-line">
          {draft.parts.map((part) => (
            <PartRow key={part.key} part={part} error={part.on ? nameError(draft, part) : null} onToggle={() => onChange(togglePart(draft, part.key))} onEdit={() => setEdited(part)} />
          ))}
          <li className="flex items-center gap-3 bg-surface-muted p-3 sm:px-4">
            <PartMark icon={FREE_ICON} size={40} />
            <div className="min-w-0">
              <p className="text-[15.5px] leading-6 font-semibold text-ink">{FREE_NAME}</p>
              <p className="text-[14px] leading-5 text-ink-muted">O que sobrar fica aqui sozinho.</p>
            </div>
          </li>
        </ul>
        <div className="mt-2 flex flex-wrap items-center gap-x-3">
          <Button ref={addRef} variant="ghost" icon={PlusIcon} className="-ml-2 text-accent-text!" onClick={() => setEdited(newPart(draft))}>
            Adicionar parte
          </Button>
          <p role="status" className="text-[14px] text-ink-muted">
            {activeParts(draft).length ? null : "Marque pelo menos uma parte."}
          </p>
        </div>
      </div>
      {edited ? (
        <PartDialog
          part={edited}
          isNew={!draft.parts.some((p) => p.key === edited.key)}
          errorOf={(part) => nameError(draft, part)}
          onSave={(part) => {
            onChange(putPart(draft, part));
            setEdited(null);
          }}
          onRemove={() => {
            removed.current = true;
            onChange(removePart(draft, edited.key));
            setEdited(null);
          }}
          onClose={() => setEdited(null)}
        />
      ) : null}
    </>
  );
}

type PartRowProps = { part: PartDraft; error: string | null; onToggle: () => void; onEdit: () => void };

/** One tap turns it on or off; its mark and the pencil open what can be changed. */
function PartRow({ part, error, onToggle, onEdit }: PartRowProps) {
  const id = useId();
  const description = presetOf(part)?.description;
  const mark = <PartMark icon={part.icon} color={part.color} size={40} className={cx("transition-opacity", !part.on && "opacity-40")} />;
  return (
    <li className="p-3 sm:px-4">
      <div className="flex items-center">
        <label className="-ml-3 grid size-11 shrink-0 cursor-pointer place-items-center rounded-xl has-focus-visible:outline-2 has-focus-visible:outline-focus">
          <input id={id} type="checkbox" className="sr-only" checked={part.on} onChange={onToggle} />
          <CheckMark checked={part.on} />
        </label>
        {part.on ? (
          // The pencil does the same for the keyboard.
          <button type="button" tabIndex={-1} aria-label={`Editar ${part.name}`} className="grid size-11 shrink-0 place-items-center rounded-full" onClick={onEdit}>
            {mark}
          </button>
        ) : (
          <label htmlFor={id} className="grid size-11 shrink-0 cursor-pointer place-items-center">
            {mark}
          </label>
        )}
        <label htmlFor={id} className="flex min-h-11 min-w-0 flex-1 cursor-pointer flex-col justify-center pl-2.5">
          <span className={cx("text-[15.5px] leading-6 font-semibold [overflow-wrap:anywhere]", part.on ? "text-ink" : "text-ink-muted")}>{part.name}</span>
          {description ? <span className="text-[14px] leading-5 text-ink-muted max-[359px]:hidden">{description}</span> : null}
        </label>
        {part.on ? <IconButton icon={PencilIcon} label={`Mudar nome, ícone e cor de ${part.name}`} className="-mr-2 size-11!" onClick={onEdit} /> : null}
      </div>
      {error ? (
        <p role="alert" className="mt-2 text-[14px] leading-5 font-medium text-danger">
          {error}
        </p>
      ) : part.id !== null && !part.on ? (
        <p role="status" className="mt-2 text-[14px] leading-5 text-ink-muted">
          Ela sai do orçamento quando você salvar. Os gastos dela continuam no app, sem uma parte.
        </p>
      ) : null}
    </li>
  );
}
