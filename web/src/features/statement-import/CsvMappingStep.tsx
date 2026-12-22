"use client";

import { useMemo } from "react";
import { Amount } from "@/components/finance/Amount";
import { TextField } from "@/components/ui/Field";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { Select, type SelectOption } from "@/components/ui/Select";
import { Switch } from "@/components/ui/Switch";
import { brDate } from "@/domain/dates";
import { applyMapping, columnNames, type CsvDelimiter, type CsvMapping } from "@/domain/import/statement-csv";
import { plural } from "@/lib/text";

const DELIMITER_OPTIONS: { value: CsvDelimiter; label: string }[] = [
  { value: ";", label: "Ponto e vírgula" },
  { value: ",", label: "Vírgula" },
  { value: "\t", label: "Tab" },
];

/** Columns of a CSV: which one is the date, the description and the amount, with the first rows read live below. */
export function CsvMappingStep({ rows, mapping, problem, onChange }: { rows: string[][]; mapping: CsvMapping; problem: string | null; onChange: (mapping: CsvMapping) => void }) {
  const set = (patch: Partial<CsvMapping>) => onChange({ ...mapping, ...patch });
  const names = columnNames(rows, mapping);
  const sample = rows[mapping.skip + (mapping.header ? 1 : 0)] ?? [];
  const columns: SelectOption[] = names.map((name, i) => ({ value: String(i), label: name, description: sample[i] ? sample[i].slice(0, 40) : undefined }));
  const result = useMemo(() => (problem ? null : applyMapping(rows, mapping)), [rows, mapping, problem]);
  const column = (label: string, value: number | null, key: "date" | "description" | "amount" | "debit" | "credit") => (
    <Select label={label} options={columns} value={value === null ? "" : String(value)} placeholder="Escolha a coluna" onChange={(v) => set({ [key]: Number(v) })} />
  );

  return (
    <>
      <p className="text-[14.5px] leading-relaxed text-ink-muted">Diga onde está cada informação. Na próxima vez, estas colunas vêm prontas para esta conta.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <span className="text-[14px] font-medium text-ink">Separador</span>
          <SegmentedControl label="Separador" size="sm" fullWidth options={DELIMITER_OPTIONS} value={mapping.delimiter} onChange={(delimiter) => set({ delimiter })} />
        </div>
        <TextField
          label="Linhas a ignorar no início"
          type="number"
          inputMode="numeric"
          min={0}
          max={100}
          value={String(mapping.skip)}
          onChange={(e) => set({ skip: Math.min(100, Math.max(0, Math.trunc(Number(e.target.value) || 0))) })}
        />
      </div>
      <Switch checked={mapping.header} onChange={(header) => set({ header })} label="A primeira linha tem os nomes das colunas" />

      <div className="grid gap-4 sm:grid-cols-2">
        {column("Data", mapping.date, "date")}
        {column("Descrição", mapping.description, "description")}
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="text-[14px] font-medium text-ink">Valor</span>
        <SegmentedControl
          label="Como aparece o valor"
          size="sm"
          fullWidth
          options={[
            { value: "single", label: "Uma coluna, com sinal" },
            { value: "split", label: "Débito e crédito" },
          ]}
          value={mapping.amount_mode}
          onChange={(amount_mode) => set(amount_mode === "split" ? { amount_mode, debit: mapping.debit ?? mapping.amount, credit: mapping.credit } : { amount_mode, amount: mapping.amount ?? mapping.debit })}
        />
      </div>
      {mapping.amount_mode === "single" ? (
        column("Coluna do valor", mapping.amount, "amount")
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {column("Débito (saídas)", mapping.debit, "debit")}
          {column("Crédito (entradas)", mapping.credit, "credit")}
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <span className="text-[14px] font-medium text-ink">Formato da data</span>
          <SegmentedControl
            label="Formato da data"
            size="sm"
            fullWidth
            options={[
              { value: "dmy", label: "31/12/2026" },
              { value: "ymd", label: "2026-12-31" },
            ]}
            value={mapping.date_format}
            onChange={(date_format) => set({ date_format })}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="text-[14px] font-medium text-ink">Formato do valor</span>
          <SegmentedControl
            label="Formato do valor"
            size="sm"
            fullWidth
            options={[
              { value: "comma", label: "1.234,56" },
              { value: "dot", label: "1,234.56" },
            ]}
            value={mapping.decimal}
            onChange={(decimal) => set({ decimal })}
          />
        </div>
      </div>
      <Switch checked={mapping.invert} onChange={(invert) => set({ invert })} label="Inverter entradas e saídas" description="Para arquivos de cartão que listam as compras como valores positivos." />

      <section aria-label="Prévia das colunas" className="rounded-2xl border border-line">
        <h3 className="border-b border-line px-4 py-2.5 text-[13px] font-semibold text-ink-muted">
          {problem ? "Prévia" : result ? `Prévia · ${plural(result.lines.length, "lançamento", "lançamentos")}${result.invalid.length ? ` · ${plural(result.invalid.length, "linha não lida", "linhas não lidas")}` : ""}` : "Prévia"}
        </h3>
        {problem ? (
          <p className="px-4 py-5 text-[14px] text-ink-muted">{problem}</p>
        ) : result && result.lines.length ? (
          <ul className="divide-y divide-line">
            {result.lines.slice(0, 6).map((l) => (
              <li key={l.line} className="flex items-center gap-3 px-4 py-2.5 text-[14px]">
                <span className="num w-[5.5rem] shrink-0 text-ink-muted">{brDate(l.date)}</span>
                <span className="min-w-0 flex-1 truncate text-ink">{l.description}</span>
                <Amount cents={l.amount_cents} className="font-semibold" />
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-4 py-5 text-[14px] text-ink-muted">Nenhuma linha lida com essas colunas. Confira a data, o valor e as linhas a ignorar.</p>
        )}
        {result?.invalid.length ? (
          <p className="border-t border-line px-4 py-2.5 text-[13px] text-ink-muted">
            Não lidas: {result.invalid.slice(0, 5).map((i) => `linha ${i.line} (${i.reason.toLowerCase()})`).join(", ")}
            {result.invalid.length > 5 ? "…" : ""}
          </p>
        ) : null}
      </section>
    </>
  );
}
