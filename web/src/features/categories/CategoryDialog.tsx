"use client";

import { CheckIcon } from "@/components/icons";
import { useState, useTransition } from "react";
import { CategoryMark } from "@/components/finance/CategoryMark";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { TextField } from "@/components/ui/Field";
import { Select } from "@/components/ui/Select";
import { notify } from "@/components/ui/Toaster";
import { CATEGORY_COLORS, CATEGORY_ICONS } from "@/config/category-icons";
import type { Category } from "@/domain/types";
import { cx } from "@/lib/cx";
import { saveCategoryAction } from "@/server/api/catalog-actions";

export type CategoryDraft = { category: Category | null; kind: "expense" | "income"; parentId: string | null };

/** "Nova categoria" / "Editar categoria": name, icon, color and (optionally) the main category it belongs to. */
export type CategoryValues = { name: string; color: string; icon: string };

/**
 * With `onPick` the dialog only collects name, color and icon and hands them back (the first-use guide keeps its drafts until a
 * step is confirmed); without it, it saves the category, as in Categorias.
 */
export function CategoryDialog({ draft, parents, onClose, onPick }: { draft: CategoryDraft; parents: Category[]; onClose: () => void; onPick?: (values: CategoryValues) => void }) {
  const c = draft.category;
  const [name, setName] = useState(c?.name ?? "");
  const [icon, setIcon] = useState(c?.icon ?? "other");
  const [color, setColor] = useState(c?.color ?? (draft.parentId ? (parents.find((p) => p.id === draft.parentId)?.color ?? CATEGORY_COLORS[0]) : CATEGORY_COLORS[0]));
  const [parentId, setParentId] = useState<string>(String(c?.parent_id ?? draft.parentId ?? "none"));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const hasChildren = c ? parents.some((p) => p.parent_id === c.id) : false;
  const parentOptions = [{ value: "none", label: "Nenhuma (categoria principal)" }, ...parents.filter((p) => !p.parent_id && p.kind === draft.kind && p.id !== c?.id && !p.archived).map((p) => ({ value: String(p.id), label: p.name, leading: <CategoryMark color={p.color} icon={p.icon} size={24} /> }))];

  const save = () => {
    if (onPick) {
      if (!name.trim()) return setError("Informe o nome da categoria.");
      onPick({ name: name.trim(), color, icon });
      return;
    }
    start(async () => {
      const r = await saveCategoryAction({ name, kind: draft.kind, color, icon, parent_id: parentId !== "none" ? parentId : null }, c?.id);
      if (!r.ok) {
        setError(r.error);
        return;
      }
      notify.success(c ? "Categoria atualizada." : "Categoria criada.");
      onClose();
    });
  };

  return (
    <Dialog writes
      open
      onClose={onClose}
      size="md"
      title={c ? "Editar categoria" : parentId !== "none" ? "Nova subcategoria" : `Nova categoria de ${draft.kind === "expense" ? "despesa" : "receita"}`}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" loading={pending} onClick={save}>
            Salvar
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <div className="flex items-end gap-4">
          <CategoryMark color={color} icon={icon} size={52} />
          <TextField className="flex-1" label="Nome" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Mercado" autoFocus />
        </div>
        {hasChildren || onPick ? null : <Select label="Subcategoria de" options={parentOptions} value={parentId} onChange={(v) => setParentId(v || "none")} search />}
        <fieldset>
          <legend className="mb-2.5 text-[14px] font-medium text-ink">Cor</legend>
          <div className="flex flex-wrap gap-2.5 p-1">
            {CATEGORY_COLORS.map((hex) => (
              <button key={hex} type="button" aria-label={`Cor #${hex}`} aria-pressed={color === hex} onClick={() => setColor(hex)} className={cx("grid size-9 place-items-center rounded-full ring-offset-2 ring-offset-surface transition", color === hex && "ring-2 ring-ink")} style={{ background: `#${hex}` }}>
                {color === hex ? <CheckIcon aria-hidden="true" className="size-4 text-white" /> : null}
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className="mb-2.5 text-[14px] font-medium text-ink">Ícone</legend>
          <div className="grid max-h-60 grid-cols-6 justify-items-center gap-2 overflow-y-auto p-1 sm:grid-cols-9">
            {CATEGORY_ICONS.map(({ key, label }) => (
              <button key={key} type="button" title={label} aria-label={label} aria-pressed={icon === key} onClick={() => setIcon(key)} className={cx("rounded-full ring-offset-2 ring-offset-surface hover:brightness-95", icon === key && "ring-2 ring-accent")}>
                <CategoryMark color={icon === key ? color : "9ca3af"} icon={key} size={42} />
              </button>
            ))}
          </div>
        </fieldset>
        {error ? <p role="alert" className="text-[14px] font-medium text-danger">{error}</p> : null}
      </div>
    </Dialog>
  );
}
