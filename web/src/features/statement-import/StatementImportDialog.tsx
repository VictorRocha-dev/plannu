"use client";

import { CircleCheckIcon } from "@/components/icons";
import Link from "next/link";
import { isId } from "@/domain/ids";
import { useCallback, useMemo, useState, useTransition } from "react";
import { Button, buttonClasses } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { notify } from "@/components/ui/Toaster";
import { useLookup } from "@/components/finance/RefsContext";
import { isOfx } from "@/domain/import/ofx";
import { MAX_STATEMENT_BYTES } from "@/domain/import/statement";
import { guessMapping, mappingProblem, readCsv, splitCsv, type CsvMapping } from "@/domain/import/statement-csv";
import { monthOf } from "@/domain/dates";
import { plural } from "@/lib/text";
import { commitStatementAction, csvPresetAction, previewStatementAction, undoStatementImportAction } from "@/server/api/statement-imports-actions";
import type { StatementPreview } from "@/server/api/statement-imports";
import type { Origin } from "@/server/api/transactions";
import { CsvMappingStep } from "./CsvMappingStep";
import { PreviewStep } from "./PreviewStep";
import { SourceStep } from "./SourceStep";

type Step = "source" | "mapping" | "preview" | "done";

/** "a12" / "c3" ↔ the origin of the server. */
const targetValue = (origin: Origin) => `${origin.type === "account" ? "a" : "c"}${origin.id}`;
const originOf = (value: string): Origin | null => {
  const m = /^([ac])(.+)$/.exec(value);
  return m && isId(m[2]) ? { type: m[1] === "a" ? "account" : "card", id: m[2] } : null;
};

type Csv = { text: string; mapping: CsvMapping };
type Done = { batch_id: string; count: number; month: string };

/**
 * "Importar extrato": choose the account or card and the file (OFX or CSV), map the columns of a CSV, review the rows
 * (duplicates come unchecked) and import them as one batch that can be undone.
 */
export function StatementImportDialog({ target: initial, onClose }: { target?: Origin | null; onClose: () => void }) {
  const refs = useLookup();
  const [step, setStep] = useState<Step>("source");
  const [target, setTarget] = useState(initial ? targetValue(initial) : "");
  const [file, setFile] = useState<File | null>(null);
  const [csv, setCsv] = useState<Csv | null>(null);
  const [preview, setPreview] = useState<StatementPreview | null>(null);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [categories, setCategories] = useState<Record<string, string | null>>({});
  const [invoice, setInvoice] = useState("");
  const [done, setDone] = useState<Done | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const origin = originOf(target);
  const originName = origin ? (origin.type === "account" ? refs.account(origin.id)?.name : refs.card(origin.id)?.name.trim()) : undefined;
  const setCategory = useCallback((key: string, id: string | null) => setCategories((c) => ({ ...c, [key]: id })), []);
  const csvRows = useMemo(() => (csv ? splitCsv(csv.text, csv.mapping.delimiter) : []), [csv]);

  const pickFile = (next: File | null) => {
    setError(null);
    if (next && next.size > MAX_STATEMENT_BYTES) {
      setFile(null);
      setError("O arquivo passa de 5 MB. Exporte um período menor.");
      return;
    }
    setFile(next);
    setCsv(null);
  };

  const fetchPreview = async (mapping: CsvMapping | null) => {
    if (!file || !origin) return;
    setError(null);
    const form = new FormData();
    form.set("file", file);
    form.set("target", target);
    if (mapping) form.set("mapping", JSON.stringify(mapping));
    const r = await previewStatementAction(form);
    if (!r.ok) return setError(r.error);
    setPreview(r.data);
    setChecked(new Set(r.data.rows.filter((row) => !row.duplicate && !row.card_payment).map((row) => row.import_key)));
    setCategories(Object.fromEntries(r.data.rows.map((row) => [row.import_key, row.category_id])));
    setInvoice(r.data.invoice?.suggested ?? "");
    setStep("preview");
  };

  /** OFX goes straight to the review; CSV first to its columns (the ones saved for this account or card, or a guess). */
  const next = () =>
    start(async () => {
      if (!file || !origin) return;
      setError(null);
      const bytes = new Uint8Array(await file.arrayBuffer());
      const csvFile = /\.(csv|txt)$/i.test(file.name) && !isOfx(bytes);
      if (!csvFile) return fetchPreview(null);
      const read = readCsv(bytes);
      if (!read.rows.length) return setError("O arquivo está vazio.");
      const preset = await csvPresetAction(origin);
      const saved = preset.ok ? preset.data : null;
      const rows = saved ? splitCsv(read.text, saved.delimiter) : read.rows;
      const width = Math.max(0, ...rows.slice(0, 200).map((r) => r.length));
      const mapping = saved && !mappingProblem(saved, width) ? saved : guessMapping(read.rows, read.delimiter);
      setCsv({ text: read.text, mapping });
      setStep("mapping");
    });

  const commit = () =>
    start(async () => {
      if (!preview || !origin) return;
      setError(null);
      const rows = preview.rows
        .filter((r) => checked.has(r.import_key))
        .map((r) => ({ import_key: r.import_key, date: r.date, description: r.description, amount_cents: r.amount_cents, category_id: categories[r.import_key] ?? null, kept_duplicate: r.duplicate?.reason ?? null }));
      const r = await commitStatementAction({ target: origin, source: preview.source, file_name: preview.file_name, invoice_month: invoice || null, rows, mapping: csv?.mapping ?? null });
      if (!r.ok) return setError(r.error);
      const latest = rows.map((row) => row.date).sort().at(-1)!;
      setDone({ ...r.data, month: monthOf(latest) });
      setStep("done");
    });

  const undo = () =>
    start(async () => {
      if (!done) return;
      const r = await undoStatementImportAction(done.batch_id);
      if (!r.ok) return setError(r.error);
      notify.success("Importação desfeita.");
      onClose();
    });

  const selectedCount = checked.size;
  const mappingError = csv ? mappingProblem(csv.mapping, Math.max(0, ...csvRows.slice(0, 200).map((r) => r.length))) : null;
  const STEPS: Record<Step, string> = { source: "Arquivo", mapping: "Colunas", preview: "Revisão", done: "Pronto" };
  const total = csv ? 3 : 2;
  const index = step === "source" ? 1 : step === "mapping" ? 2 : total;

  const footer =
    step === "source" ? (
      <div className="flex justify-end gap-2">
        <Button onClick={onClose}>Cancelar</Button>
        <Button variant="primary" disabled={!file || !origin} loading={pending} onClick={next}>
          Continuar
        </Button>
      </div>
    ) : step === "mapping" ? (
      <div className="flex justify-end gap-2">
        <Button onClick={() => setStep("source")}>Voltar</Button>
        <Button variant="primary" disabled={Boolean(mappingError)} loading={pending} onClick={() => start(() => fetchPreview(csv!.mapping))}>
          Continuar
        </Button>
      </div>
    ) : step === "preview" ? (
      <div className="flex justify-end gap-2">
        <Button onClick={() => setStep(csv ? "mapping" : "source")}>Voltar</Button>
        <Button variant="primary" disabled={!selectedCount} loading={pending} onClick={commit}>
          {selectedCount ? `Importar ${plural(selectedCount, "lançamento", "lançamentos")}` : "Importar"}
        </Button>
      </div>
    ) : (
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="dangerOutline" loading={pending} onClick={undo}>
          Desfazer importação
        </Button>
        <Button variant="primary" onClick={onClose}>
          Concluir
        </Button>
      </div>
    );

  return (
    <Dialog writes
      open
      onClose={onClose}
      variant="side"
      size="lg"
      title="Importar extrato"
      description={step === "done" ? undefined : `Passo ${index} de ${total} · ${STEPS[step]}`}
      footer={footer}
    >
      <div className="flex flex-col gap-5">
        {step === "source" ? (
          <SourceStep target={target} onTarget={setTarget} file={file} onFile={pickFile} />
        ) : step === "mapping" && csv ? (
          <CsvMappingStep rows={csvRows} mapping={csv.mapping} problem={mappingError} onChange={(mapping) => setCsv({ ...csv, mapping })} />
        ) : step === "preview" && preview ? (
          <PreviewStep preview={preview} checked={checked} onChecked={setChecked} categories={categories} onCategory={setCategory} invoice={invoice} onInvoice={setInvoice} />
        ) : done ? (
          <div className="flex flex-col items-center gap-2 px-2 py-10 text-center">
            <span className="mb-2 grid size-12 place-items-center rounded-full bg-accent-soft text-accent-text">
              <CircleCheckIcon aria-hidden="true" className="size-7" />
            </span>
            <p className="text-[18px] font-semibold tracking-tight text-ink">{plural(done.count, "lançamento importado", "lançamentos importados")}</p>
            <p className="text-[14.5px] text-ink-muted">{originName ? `Em ${originName}. ` : ""}Se algo saiu errado, desfaça a importação: tudo o que ela trouxe sai junto.</p>
            {origin ? (
              <Link href={`/lancamentos?origem=${target}&mes=${done.month}`} onClick={onClose} className={buttonClasses("secondary", "md", "mt-4")}>
                Ver lançamentos
              </Link>
            ) : null}
          </div>
        ) : null}
        {error ? (
          <p role="alert" className="text-[14px] font-medium text-danger">
            {error}
          </p>
        ) : null}
      </div>
    </Dialog>
  );
}
