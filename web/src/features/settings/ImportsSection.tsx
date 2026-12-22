"use client";

import { FileTextIcon, HistoryIcon } from "@/components/icons";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { notify } from "@/components/ui/Toaster";
import { brDate } from "@/domain/dates";
import { formatBRL } from "@/domain/money";
import { StatementImportDialog } from "@/features/statement-import/StatementImportDialog";
import { plural } from "@/lib/text";
import { undoStatementImportAction } from "@/server/api/statement-imports-actions";
import type { StatementBatch } from "@/server/api/statement-imports";
import { Section } from "./Section";

const WHEN = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
/** `created_at` is the API's instant (ISO 8601, with the "Z"). */
const when = (createdAt: string) => WHEN.format(new Date(createdAt));

/** "Importações" of Configurações: the statements brought from files, each one can be undone. */
export function ImportsSection({ batches }: { batches: StatementBatch[] }) {
  const [importing, setImporting] = useState(false);
  const [undoing, setUndoing] = useState<StatementBatch | null>(null);
  const [pending, start] = useTransition();

  const undo = () =>
    start(async () => {
      if (!undoing) return;
      const r = await undoStatementImportAction(undoing.id);
      if (r.ok) notify.success("Importação desfeita.", plural(r.data, "lançamento removido", "lançamentos removidos"));
      else notify.error(r.error);
      setUndoing(null);
    });

  return (
    <Section title="Importações" description="Extratos trazidos de arquivos OFX ou CSV" icon={HistoryIcon}>
      {batches.length ? (
        <ul className="divide-y divide-line">
          {batches.map((b) => (
            <li key={b.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-surface-muted text-ink-muted max-sm:hidden">
                <FileTextIcon aria-hidden="true" className="size-5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-medium text-ink" title={b.file_name}>
                  {b.file_name}
                </p>
                <p className="text-[13.5px] text-ink-muted">
                  {b.origin_name ?? "Conta removida"} · {when(b.created_at)} · {plural(b.count, "lançamento", "lançamentos")}
                  {b.first_date && b.last_date ? ` de ${brDate(b.first_date)} a ${brDate(b.last_date)}` : ""}
                </p>
                <p className="num text-[13.5px] text-ink-muted">
                  Entradas <span className="whitespace-nowrap">{formatBRL(b.income_cents)}</span> · saídas <span className="whitespace-nowrap">{formatBRL(-b.expense_cents)}</span>
                </p>
              </div>
              <Button size="sm" variant="dangerOutline" onClick={() => setUndoing(b)}>
                Desfazer
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[14.5px] text-ink-muted">Nenhuma importação ainda. Traga o extrato do banco em OFX ou CSV pelo botão abaixo ou pelo menu de Lançamentos.</p>
      )}
      <div className="mt-5 border-t border-line pt-5">
        <Button variant="soft" icon={FileTextIcon} onClick={() => setImporting(true)}>
          Importar extrato
        </Button>
      </div>

      {importing ? <StatementImportDialog onClose={() => setImporting(false)} /> : null}
      <Dialog writes
        open={undoing !== null}
        alert
        onClose={() => setUndoing(null)}
        size="sm"
        tone="danger"
        icon={HistoryIcon}
        title="Desfazer esta importação?"
        description={undoing ? `${plural(undoing.count, "lançamento", "lançamentos")} de "${undoing.file_name}" serão excluídos, mesmo os que você editou depois.` : undefined}
        footer={
          <>
            <Button onClick={() => setUndoing(null)}>Cancelar</Button>
            <Button variant="danger" loading={pending} onClick={undo}>
              Desfazer importação
            </Button>
          </>
        }
      />
    </Section>
  );
}
