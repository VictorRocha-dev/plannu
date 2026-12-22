"use client";

import { CirclePlusIcon, TrashIcon, XIcon } from "@/components/icons";
import { useState, useTransition } from "react";
import { RegistryPanel } from "@/components/common/Registry";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { TextField } from "@/components/ui/Field";
import { notify } from "@/components/ui/Toaster";
import type { Tag } from "@/domain/types";
import { plural } from "@/lib/text";
import { deleteTagAction, saveTagAction } from "@/server/api/catalog-actions";

export function TagsView({ tags }: { tags: Tag[] }) {
  const [editing, setEditing] = useState<Tag | "new" | null>(null);
  const [removing, setRemoving] = useState<Tag | null>(null);

  return (
    <>
      <RegistryPanel
        title="Tags"
        action={
          <Button variant="soft" icon={CirclePlusIcon} onClick={() => setEditing("new")}>
            Nova tag
          </Button>
        }
      >
        {tags.length === 0 ? (
          <p className="text-[15px] text-ink-muted">Nenhuma tag criada. Use tags para agrupar lançamentos por assunto, como viagem ou trabalho.</p>
        ) : (
          <ul className="flex flex-wrap gap-2.5">
            {tags.map((tag) => (
              <li key={tag.id} className="flex h-10 max-w-full items-center rounded-xl border border-line-strong text-[15px] font-medium text-ink transition-colors hover:border-ink-subtle">
                <button type="button" aria-label={`Renomear a tag ${tag.name}`} onClick={() => setEditing(tag)} className="h-full min-w-0 truncate rounded-l-xl pr-1 pl-3.5">
                  {tag.name}
                </button>
                <button type="button" aria-label={`Excluir a tag ${tag.name}`} onClick={() => setRemoving(tag)} className="grid h-full w-9 shrink-0 place-items-center rounded-r-xl text-ink-subtle transition-colors hover:text-danger">
                  <XIcon aria-hidden="true" className="size-[18px]" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </RegistryPanel>
      {editing ? <TagDialog tag={editing === "new" ? null : editing} onClose={() => setEditing(null)} /> : null}
      {removing ? <DeleteTagDialog tag={removing} onClose={() => setRemoving(null)} /> : null}
    </>
  );
}

function DeleteTagDialog({ tag, onClose }: { tag: Tag; onClose: () => void }) {
  const [pending, start] = useTransition();
  const remove = () =>
    start(async () => {
      const r = await deleteTagAction(tag.id);
      if (!r.ok) return void notify.error(r.error);
      notify.success("Tag excluída.");
      onClose();
    });
  return (
    <Dialog writes
      open
      alert
      size="sm"
      tone="danger"
      icon={TrashIcon}
      onClose={onClose}
      title={`Excluir a tag "${tag.name}"?`}
      description={tag.usage ? `${plural(tag.usage, "lançamento usa", "lançamentos usam")} esta tag. ${tag.usage === 1 ? "Ele continua, só perde" : "Eles continuam, só perdem"} a tag.` : "Nenhum lançamento usa esta tag."}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="danger" loading={pending} onClick={remove}>
            Excluir
          </Button>
        </>
      }
    />
  );
}

function TagDialog({ tag, onClose }: { tag: Tag | null; onClose: () => void }) {
  const [name, setName] = useState(tag?.name ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const save = () =>
    start(async () => {
      const r = await saveTagAction(name, tag?.id);
      if (!r.ok) {
        setError(r.error);
        return;
      }
      notify.success(tag ? "Tag renomeada." : "Tag criada.");
      onClose();
    });
  return (
    <Dialog writes
      open
      onClose={onClose}
      size="sm"
      title={tag ? "Renomear tag" : "Nova tag"}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" loading={pending} onClick={save}>
            Salvar
          </Button>
        </>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <TextField label="Nome" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: viagem" autoFocus error={error} />
      </form>
    </Dialog>
  );
}
