"use client";

import { PaperclipIcon } from "@/components/icons";
import { useId, useRef, useState, type DragEvent } from "react";
import { ATTACHMENT_ACCEPT, MAX_ATTACHMENTS } from "@/domain/attachments";
import { cx } from "@/lib/cx";
import { AttachmentList, type AttachmentItem } from "./AttachmentList";
import { readFiles } from "./files";

/** Picker (click or drop) and list of a lançamento's files. Nothing is sent or removed here: the form does it when saving. */
export function AttachmentsField({ items, onAdd, onRemove }: { items: AttachmentItem[]; onAdd: (items: AttachmentItem[]) => void; onRemove: (item: AttachmentItem) => void }) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [dragging, setDragging] = useState(false);
  const full = items.length >= MAX_ATTACHMENTS;

  async function add(files: File[]) {
    if (!files.length) return;
    const result = await readFiles(files, MAX_ATTACHMENTS - items.length);
    setErrors(result.errors);
    if (result.items.length) onAdd(result.items);
  }

  const drag = {
    onDragOver: (e: DragEvent) => {
      e.preventDefault();
      setDragging(true);
    },
    onDragLeave: () => setDragging(false),
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      setDragging(false);
      void add([...e.dataTransfer.files]);
    },
  };

  return (
    <div className="flex flex-col gap-2.5" {...drag}>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        accept={ATTACHMENT_ACCEPT}
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = ""; // The same file can be picked again after being removed.
          void add(files);
        }}
      />
      {full ? null : (
        <button
          type="button"
          aria-describedby={`${id}-hint`}
          onClick={() => input.current?.click()}
          className={cx(
            "flex min-h-16 w-full items-center justify-center gap-2 rounded-2xl border-[1.5px] border-dashed px-3 text-[14px] font-medium transition-colors",
            dragging ? "border-accent bg-accent-soft text-accent-text" : "border-line-strong text-ink hover:bg-surface-muted",
          )}
        >
          <PaperclipIcon aria-hidden="true" className="size-[18px]" />
          Escolher ou arrastar arquivos
        </button>
      )}
      <p id={`${id}-hint`} className="text-[13px] text-ink-muted">
        Imagens ou PDF, até 10 MB cada. {items.length ? `${items.length} de ${MAX_ATTACHMENTS}.` : `Até ${MAX_ATTACHMENTS} arquivos.`}
      </p>
      {errors.length ? (
        <ul role="alert" className="text-[13px] font-medium break-words text-danger">
          {errors.map((message) => (
            <li key={message}>{message}</li>
          ))}
        </ul>
      ) : null}
      {items.length ? <AttachmentList items={items} onRemove={onRemove} /> : null}
    </div>
  );
}
