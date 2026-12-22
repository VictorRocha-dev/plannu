import { useRef, useState } from "react";
import { PartMark } from "@/components/finance/PartMark";
import { CheckIcon } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { TextField } from "@/components/ui/Field";
import { CATEGORY_ICONS } from "@/config/category-icons";
import { PART_COLORS } from "@/domain/budget";
import { cx } from "@/lib/cx";
import { MAX_NAME, type PartDraft } from "./draft";

/** In the order of `PART_COLORS`. */
const COLOR_NAMES = ["Azul", "Laranja", "Azul-claro", "Rosa", "Mostarda", "Roxo", "Vermelho"];

type Props = {
  part: PartDraft;
  isNew: boolean;
  /** Why this name cannot be used. */
  errorOf: (part: PartDraft) => string | null;
  onSave: (part: PartDraft) => void;
  onRemove: () => void;
  onClose: () => void;
};

/** Name, color and icon of a part. Nothing changes in the list until it is confirmed. */
export function PartDialog({ part: initial, isNew, errorOf, onSave, onRemove, onClose }: Props) {
  const [part, setPart] = useState(initial);
  const [tried, setTried] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const error = errorOf(part);

  const save = () => {
    if (!error) return onSave({ ...part, name: part.name.trim() });
    setTried(true);
    nameRef.current?.focus();
  };

  return (
    <Dialog writes
      open
      onClose={onClose}
      size="sm"
      title={isNew ? "Nova parte" : "Editar parte"}
      initialFocus={isNew ? nameRef : undefined}
      footer={
        <>
          {/* A ready-made part is turned off in the list. */}
          {isNew || part.preset !== null ? (
            <Button onClick={onClose}>Cancelar</Button>
          ) : (
            <Button variant="dangerOutline" onClick={onRemove}>
              Remover parte
            </Button>
          )}
          <Button variant="primary" onClick={save}>
            {isNew ? "Adicionar" : "Pronto"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <div className="flex items-start gap-3">
          <PartMark icon={part.icon} color={part.color} size={48} className="mt-7" />
          <TextField
            ref={nameRef}
            type="text"
            className="flex-1"
            label="Nome"
            placeholder="Ex.: Filhos"
            value={part.name}
            maxLength={MAX_NAME}
            autoComplete="off"
            enterKeyHint="done"
            // Still empty is not a mistake before the first try.
            error={part.name || tried ? error : null}
            onChange={(e) => setPart({ ...part, name: e.target.value })}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              save();
            }}
          />
        </div>
        <fieldset>
          <legend className="mb-1.5 text-[14px] font-medium text-ink">Cor</legend>
          <div className="-mx-1.5 grid grid-cols-7 justify-items-center max-[359px]:grid-cols-4">
            {PART_COLORS.map((color, i) => (
              <button key={color} type="button" aria-label={COLOR_NAMES[i]} aria-pressed={part.color === color} onClick={() => setPart({ ...part, color })} className="grid size-11 place-items-center rounded-full">
                <span className={cx("grid size-8 place-items-center rounded-full text-white ring-offset-2 ring-offset-surface", part.color === color && "ring-2 ring-ink")} style={{ background: `#${color}` }}>
                  {part.color === color ? <CheckIcon aria-hidden="true" className="size-4" /> : null}
                </span>
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className="mb-1.5 text-[14px] font-medium text-ink">Ícone</legend>
          <div className="-mx-1.5 grid grid-cols-[repeat(auto-fill,minmax(44px,1fr))] justify-items-center gap-y-1">
            {CATEGORY_ICONS.map(({ key, label }) => (
              <button key={key} type="button" title={label} aria-label={label} aria-pressed={part.icon === key} onClick={() => setPart({ ...part, icon: key })} className="grid size-11 place-items-center rounded-full">
                <PartMark icon={key} color={part.icon === key ? part.color : undefined} size={40} />
              </button>
            ))}
          </div>
        </fieldset>
      </div>
    </Dialog>
  );
}
