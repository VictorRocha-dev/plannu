"use client";

import { ArchiveIcon, ArchiveRestoreIcon, CirclePlusIcon, EllipsisVerticalIcon, ListIcon, PencilIcon, PlusIcon, TrashIcon } from "@/components/icons";
import { usePathname, useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { registryTitleClasses } from "@/components/common/Registry";
import { CategoryMark } from "@/components/finance/CategoryMark";
import { panelClasses } from "@/components/layout/Page";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { Select } from "@/components/ui/Select";
import { notify } from "@/components/ui/Toaster";
import { Tooltip } from "@/components/ui/Tooltip";
import type { Category } from "@/domain/types";
import { ActionMenu, type MenuAction } from "@/features/transactions/ActionMenu";
import { cx } from "@/lib/cx";
import { archiveCategoryAction, deleteCategoryAction } from "@/server/api/catalog-actions";
import { CategoryDialog, type CategoryDraft } from "./CategoryDialog";

export function CategoriesView({ categories, usage, kind }: { categories: Category[]; usage: Record<string, number>; kind: "expense" | "income" }) {
  const router = useRouter();
  const pathname = usePathname();
  const [draft, setDraft] = useState<CategoryDraft | null>(null);
  const [removing, setRemoving] = useState<Category | null>(null);
  const [pending, start] = useTransition();
  const ofKind = categories.filter((c) => c.kind === kind);
  const mains = ofKind.filter((c) => !c.parent_id);
  const children = (id: string) => ofKind.filter((c) => c.parent_id === id);
  const active = mains.filter((c) => !c.archived);
  const archived = ofKind.filter((c) => c.archived && (!c.parent_id || !ofKind.find((p) => p.id === c.parent_id)?.archived));

  const archive = (c: Category) =>
    start(async () => {
      const r = await archiveCategoryAction(c.id, !c.archived);
      if (r.ok) notify.success(c.archived ? "Categoria desarquivada." : "Categoria arquivada.");
      else notify.error(r.error);
    });

  /** The same actions, as icons on hover (desktop) and as a menu (phones, where five icons would hide the name). */
  const actionsOf = (c: Category): MenuAction[] => [
    ...(!c.parent_id && !c.archived ? [{ label: "Nova subcategoria", icon: PlusIcon, onSelect: () => setDraft({ category: null, kind, parentId: c.id }) }] : []),
    { label: "Ver lançamentos", icon: ListIcon, onSelect: () => router.push(`/lancamentos?cat=${c.id}`) },
    { label: "Editar", icon: PencilIcon, onSelect: () => setDraft({ category: c, kind, parentId: c.parent_id }) },
    { label: c.archived ? "Desarquivar" : "Arquivar", icon: c.archived ? ArchiveRestoreIcon : ArchiveIcon, onSelect: () => archive(c) },
    { label: "Excluir", icon: TrashIcon, danger: true, onSelect: () => setRemoving(c) },
  ];

  const iconButton = "grid size-10 shrink-0 place-items-center rounded-xl text-ink-muted hover:bg-surface hover:text-ink";
  const actions = (c: Category) => (
    <>
      <div className="absolute right-2 hidden gap-0.5 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 sm:flex">
        {actionsOf(c).map(({ label, icon: ActionIcon, danger, onSelect }) => (
          <Tooltip key={label} content={label}>
            <button type="button" disabled={pending} aria-label={`${label}: ${c.name}`} onClick={onSelect} className={cx(iconButton, danger && "hover:text-danger")}>
              <ActionIcon aria-hidden="true" className="size-5" />
            </button>
          </Tooltip>
        ))}
      </div>
      <div className="sm:hidden">
        <ActionMenu
          actions={actionsOf(c)}
          trigger={
            <button type="button" aria-label={`Opções de ${c.name}`} className={iconButton}>
              <EllipsisVerticalIcon aria-hidden="true" className="size-5" />
            </button>
          }
        />
      </div>
    </>
  );

  const row = (c: Category, sub = false) => (
    <div className={cx("group relative flex items-center gap-4 rounded-2xl pr-2 hover:bg-surface-muted", sub ? "min-h-13 py-1.5 pl-8 sm:pl-[54px]" : "min-h-16 py-2.5 pl-3")}>
      <CategoryMark color={c.color} icon={c.icon} size={sub ? 32 : 44} />
      <span className={cx("min-w-0 flex-1 truncate text-ink", sub ? "text-[15px]" : "text-[16px] font-semibold")}>{c.name}</span>
      <span className="num hidden shrink-0 pr-2 text-[14px] text-ink-muted transition-opacity group-focus-within:opacity-0 group-hover:opacity-0 sm:block">{usage[c.id] ? `${usage[c.id]} lançamentos` : ""}</span>
      {actions(c)}
    </div>
  );

  return (
    <>
      <section className={panelClasses}>
        <header className="mb-3 flex min-h-11 flex-wrap items-center gap-x-5 gap-y-3">
          <h2 className={cx(registryTitleClasses, "mr-auto")}>Categorias</h2>
          <SegmentedControl
            className="max-sm:order-last max-sm:w-full max-sm:*:flex-1"
            label="Tipo de categoria"
            value={kind}
            onChange={(v) => router.push(v === "income" ? `${pathname}?tipo=receitas` : pathname, { scroll: false })}
            options={[
              { value: "expense", label: "Despesas", count: categories.filter((c) => c.kind === "expense" && !c.archived).length },
              { value: "income", label: "Receitas", count: categories.filter((c) => c.kind === "income" && !c.archived).length },
            ]}
          />
          <Button variant="soft" icon={CirclePlusIcon} onClick={() => setDraft({ category: null, kind, parentId: null })}>
            Nova categoria
          </Button>
        </header>
        <ul className="-mx-2 divide-y divide-line sm:-mx-3">
          {active.map((c) => (
            <li key={c.id} className="py-1.5">
              {row(c)}
              {children(c.id)
                .filter((s) => !s.archived)
                .map((s) => (
                  <div key={s.id}>{row(s, true)}</div>
                ))}
            </li>
          ))}
        </ul>
      </section>
      {archived.length ? (
        <>
          <h2 className="mt-8 mb-3 px-1 text-[15px] font-medium text-ink-muted">Arquivadas</h2>
          <section className="rounded-3xl border border-line bg-surface p-2 sm:p-3">
            {archived.map((c) => (
              <div key={c.id}>{row(c)}</div>
            ))}
          </section>
        </>
      ) : null}
      {draft ? <CategoryDialog draft={draft} parents={categories} onClose={() => setDraft(null)} /> : null}
      {removing ? <DeleteCategoryDialog category={removing} categories={ofKind} usage={usage[removing.id] ?? 0} onClose={() => setRemoving(null)} /> : null}
    </>
  );
}

function DeleteCategoryDialog({ category, categories, usage, onClose }: { category: Category; categories: Category[]; usage: number; onClose: () => void }) {
  const [moveTo, setMoveTo] = useState("none");
  const [pending, start] = useTransition();
  const options = [{ value: "none", label: "Deixar sem categoria" }, ...categories.filter((c) => c.id !== category.id && !c.archived).map((c) => ({ value: String(c.id), label: c.name, leading: <CategoryMark color={c.color} icon={c.icon} size={24} /> }))];
  const remove = () =>
    start(async () => {
      const r = await deleteCategoryAction(category.id, moveTo !== "none" ? moveTo : null);
      if (!r.ok) {
        notify.error(r.error);
        return;
      }
      notify.success("Categoria excluída.");
      onClose();
    });
  return (
    <Dialog writes
      open
      alert
      onClose={onClose}
      tone="danger"
      icon={TrashIcon}
      title={`Excluir "${category.name}"?`}
      description={usage ? `Ela está em ${usage} lançamentos. Escolha para onde eles vão.` : "Nenhum lançamento usa esta categoria."}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="danger" loading={pending} onClick={remove}>
            Excluir
          </Button>
        </>
      }
    >
      {usage ? <Select label="Mover lançamentos para" options={options} value={moveTo} onChange={setMoveTo} search /> : null}
    </Dialog>
  );
}
