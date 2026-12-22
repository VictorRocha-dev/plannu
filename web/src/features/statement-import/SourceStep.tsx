"use client";

import { FileTextIcon, XIcon } from "@/components/icons";
import { useId, useRef, useState, type DragEvent } from "react";
import { originOptions } from "@/components/finance/options";
import { useRefs } from "@/components/finance/RefsContext";
import { Select } from "@/components/ui/Select";
import { cx } from "@/lib/cx";

const ACCEPT = ".ofx,.qfx,.csv,.txt";

const sizeText = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} MB`);

/** First step: where the lançamentos go, and the file. */
export function SourceStep({ target, onTarget, file, onFile }: { target: string; onTarget: (value: string) => void; file: File | null; onFile: (file: File | null) => void }) {
  const refs = useRefs();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const drag = {
    onDragOver: (e: DragEvent) => {
      e.preventDefault();
      setDragging(true);
    },
    onDragLeave: () => setDragging(false),
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      setDragging(false);
      const dropped = e.dataTransfer.files[0];
      if (dropped) onFile(dropped);
    },
  };

  return (
    <>
      <Select label="Conta ou cartão" placeholder="Escolha onde lançar" options={originOptions(refs.accounts, refs.cards)} value={target} onChange={onTarget} search={refs.accounts.length + refs.cards.length > 8} />

      <div className="flex flex-col gap-2.5" {...drag}>
        <span className="text-[14px] font-medium text-ink">Arquivo do extrato</span>
        <input
          ref={input}
          type="file"
          hidden
          accept={ACCEPT}
          onChange={(e) => {
            const picked = e.target.files?.[0] ?? null;
            e.target.value = "";
            if (picked) onFile(picked);
          }}
        />
        {file ? (
          <div className="flex items-center gap-3 rounded-2xl border border-line px-4 py-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-surface-muted text-ink-muted">
              <FileTextIcon aria-hidden="true" className="size-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] font-medium text-ink">{file.name}</span>
              <span className="block text-[13px] text-ink-muted">{sizeText(file.size)}</span>
            </span>
            <button type="button" onClick={() => input.current?.click()} className="rounded-lg px-2.5 py-1.5 text-[14px] font-medium text-accent-text hover:bg-surface-muted">
              Trocar
            </button>
            <button type="button" aria-label="Remover arquivo" onClick={() => onFile(null)} className="grid size-9 place-items-center rounded-lg text-ink-muted hover:bg-surface-muted hover:text-ink">
              <XIcon aria-hidden="true" className="size-[18px]" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            aria-describedby={`${id}-hint`}
            onClick={() => input.current?.click()}
            className={cx(
              "flex min-h-32 w-full flex-col items-center justify-center gap-2 rounded-2xl border-[1.5px] border-dashed px-4 text-[15px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus",
              dragging ? "border-accent bg-accent-soft text-accent-text" : "border-line-strong text-ink hover:bg-surface-muted",
            )}
          >
            <FileTextIcon aria-hidden="true" className="size-6 text-ink-muted" />
            Escolher ou arrastar o arquivo
            <span className="text-[13px] font-normal text-ink-muted">.ofx ou .csv, até 5 MB</span>
          </button>
        )}
        <p id={`${id}-hint`} className="text-[13px] leading-relaxed text-ink-muted">
          No app ou site do banco, procure Extrato → Exportar → OFX. Se o banco só der planilha, salve como CSV.
        </p>
      </div>
    </>
  );
}
