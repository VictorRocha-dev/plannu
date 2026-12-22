"use client";

import { withBase } from "@/config/app-base";
import { DownloadIcon, FileImageIcon, FileTextIcon, XIcon } from "@/components/icons";
import { useCallback, useState } from "react";
import { Tooltip } from "@/components/ui/Tooltip";
import { formatFileSize, hasPreview } from "@/domain/attachments";
import { cx } from "@/lib/cx";

export type AttachmentItem = { key: string; name: string; mime: string; size: number } & ({ id: string } | { file: File });

const action = "grid size-8 shrink-0 place-items-center rounded-lg text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink max-sm:size-10";

/** Files with thumbnail, name and size. Saved ones open in a new tab and download; with `onRemove`, each can be removed. */
export function AttachmentList({ items, onRemove }: { items: AttachmentItem[]; onRemove?: (item: AttachmentItem) => void }) {
  return (
    <ul className="flex flex-col gap-2">
      {items.map((item) => {
        const url = "id" in item ? withBase(`/api/attachments/${item.id}`) : null;
        const text = (
          <>
            <Thumbnail item={item} />
            <span className="min-w-0 flex-1">
              <span className={cx("block truncate text-[14px] font-medium text-ink", url && "group-hover:underline")}>{item.name}</span>
              <span className="num block text-[12.5px] text-ink-muted">{formatFileSize(item.size)}</span>
            </span>
          </>
        );
        return (
          <li key={item.key} className="flex items-center gap-0.5 rounded-2xl border border-line p-2">
            {url ? (
              <a href={url} target="_blank" rel="noreferrer" className="group flex min-w-0 flex-1 items-center gap-2.5 rounded-lg">
                {text}
              </a>
            ) : (
              <span className="flex min-w-0 flex-1 items-center gap-2.5">{text}</span>
            )}
            {url ? (
              <Tooltip content="Baixar">
                <a href={`${url}?download=1`} download={item.name} aria-label={`Baixar ${item.name}`} className={action}>
                  <DownloadIcon aria-hidden="true" className="size-[18px]" />
                </a>
              </Tooltip>
            ) : null}
            {onRemove ? (
              <Tooltip content="Remover">
                <button type="button" aria-label={`Remover ${item.name}`} onClick={() => onRemove(item)} className={cx(action, "hover:text-danger")}>
                  <XIcon aria-hidden="true" className="size-[18px]" />
                </button>
              </Tooltip>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

function Thumbnail({ item }: { item: AttachmentItem }) {
  const [failed, setFailed] = useState(false);
  const file = "file" in item ? item.file : null;
  const id = "id" in item ? item.id : null;
  // A file still in the form is drawn from memory, and the memory is released with the image.
  const ref = useCallback(
    (img: HTMLImageElement | null) => {
      if (!img) return;
      const url = file ? URL.createObjectURL(file) : withBase(`/api/attachments/${id}`);
      img.src = url;
      return () => {
        if (file) URL.revokeObjectURL(url);
      };
    },
    [file, id],
  );
  const box = "size-11 shrink-0 rounded-lg";
  if (hasPreview(item.mime) && !failed) {
    // eslint-disable-next-line @next/next/no-img-element -- private file behind the session, or a local blob
    return <img ref={ref} alt="" onError={() => setFailed(true)} className={cx(box, "bg-surface-muted object-cover")} />;
  }
  const FileGlyph = item.mime === "application/pdf" ? FileTextIcon : FileImageIcon;
  return (
    <span aria-hidden="true" className={cx(box, "grid place-items-center bg-accent-soft text-accent-text")}>
      <FileGlyph className="size-5" />
    </span>
  );
}
