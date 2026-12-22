import { useId, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import type { IsoDate } from "@/domain/dates";
import { isQuoted } from "@/domain/investments";
import { formatBRL } from "@/domain/money";
import { CLASS_INFO } from "../classes";
import { entryReady, entryTitle, entryTotal, patchEntry, type Entry } from "../entry";
import { EntryFields } from "../EntryFields";

type Props = {
  entry: Entry;
  /** Not in the list yet. */
  isNew: boolean;
  bank: string | null;
  today: IsoDate;
  onSave: (entry: Entry) => void;
  onRemove: () => void;
  onClose: () => void;
};

/** One investment of the first steps: kept in the list, saved with the others at the end. */
export function EntryDialog({ entry: initial, isNew, bank, today, onSave, onRemove, onClose }: Props) {
  const [entry, setEntry] = useState(initial);
  const formId = useId();
  const firstRef = useRef<HTMLInputElement>(null);
  const ready = entryReady(entry, today);
  const total = entryTotal(entry);
  const name = isQuoted(entry.class) ? entryTitle(entry) : isNew ? CLASS_INFO[entry.class].title.toLowerCase() : entryTitle(entry);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    // The dialog lives in a portal, but React still bubbles its submit to the form of the steps around it.
    event.stopPropagation();
    if (ready) onSave(entry);
  };
  return (
    <Dialog writes
      open
      onClose={onClose}
      size="lg"
      title={isNew ? `Adicionar ${entry.class === "fund" ? "fundo" : name}` : `Editar ${name}`}
      initialFocus={firstRef}
      footer={
        <>
          {isNew ? null : (
            <Button variant="dangerSoft" onClick={onRemove} className="max-sm:w-full sm:mr-auto">
              Remover
            </Button>
          )}
          <Button onClick={onClose} className="max-sm:flex-1">
            Cancelar
          </Button>
          <Button type="submit" form={formId} variant="primary" disabled={!ready} className="num max-sm:flex-1">
            {isNew ? (total > 0 ? `Adicionar ${formatBRL(total)}` : "Adicionar") : "Salvar"}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} noValidate className="flex flex-col gap-5">
        <EntryFields entry={entry} today={today} lockAsset onChange={(patch) => setEntry((e) => patchEntry(e, patch, bank))} firstRef={firstRef} />
      </form>
    </Dialog>
  );
}
