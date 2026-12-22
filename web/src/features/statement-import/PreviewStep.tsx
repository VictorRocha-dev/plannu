"use client";

import { CircleAlertIcon } from "@/components/icons";
import { memo, useCallback, useMemo, useState, type Dispatch, type SetStateAction } from "react";
import { Amount } from "@/components/finance/Amount";
import { categoryOptions } from "@/components/finance/options";
import { useRefs } from "@/components/finance/RefsContext";
import { Button } from "@/components/ui/Button";
import { CheckMark } from "@/components/ui/Marks";
import { Select, type SelectOption } from "@/components/ui/Select";
import { addMonths, brDate, monthLabel } from "@/domain/dates";
import { statementTotals } from "@/domain/import/statement";
import { formatBRL } from "@/domain/money";
import { cx } from "@/lib/cx";
import type { PreviewRow, StatementPreview } from "@/server/import/statements";

const PAGE = 100;
const NO_CATEGORY = "0";

/** Checkbox drawn as the design's mark; the native input keeps keyboard and screen readers working. */
function RowCheck({ checked, onChange, label, indeterminate = false }: { checked: boolean; onChange: (checked: boolean) => void; label: string; indeterminate?: boolean }) {
  return (
    <label className="relative grid size-10 shrink-0 cursor-pointer place-items-center rounded-lg hover:bg-surface-muted">
      <input
        type="checkbox"
        aria-label={label}
        checked={checked}
        ref={(el) => {
          if (el) el.indeterminate = indeterminate;
        }}
        onChange={(e) => onChange(e.target.checked)}
        className="peer absolute inset-0 m-0 cursor-pointer opacity-0"
      />
      <CheckMark checked={checked} className="peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus" />
    </label>
  );
}

const Badge = ({ children }: { children: string }) => <span className="shrink-0 rounded-md bg-surface-muted px-1.5 py-px text-[12px] font-medium text-ink-muted">{children}</span>;

type RowProps = {
  row: PreviewRow;
  checked: boolean;
  onToggle: (key: string, checked: boolean) => void;
  category: number | null;
  onCategory: (key: string, id: number | null) => void;
  options: SelectOption[];
};

const Row = memo(function Row({ row, checked, onToggle, category, onCategory, options }: RowProps) {
  return (
    <li className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1.5 py-2.5 sm:grid-cols-[auto_minmax(0,1fr)_13rem_7.5rem] sm:gap-x-3">
      <RowCheck checked={checked} onChange={(v) => onToggle(row.import_key, v)} label={`Importar ${row.description}`} />
      <div className="min-w-0">
        <p className={cx("truncate text-[14.5px] font-medium", checked ? "text-ink" : "text-ink-muted")} title={row.description}>
          {row.description}
        </p>
        <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[13px] text-ink-muted">
          <span className="num">{brDate(row.date)}</span>
          {row.duplicate ? <Badge>Já existe</Badge> : null}
          {row.installment ? <Badge>{`Parcela ${row.installment.number}/${row.installment.total}`}</Badge> : null}
          {row.card_payment ? <Badge>Pagamento da fatura</Badge> : null}
        </p>
      </div>
      <Amount cents={row.amount_cents} className="text-right text-[14.5px] font-semibold sm:order-last" />
      <div className="col-start-2 col-end-4 sm:col-auto">
        <Select hideLabel label={`Categoria de ${row.description}`} options={options} value={category === null ? NO_CATEGORY : String(category)} onChange={(v) => onCategory(row.import_key, v === NO_CATEGORY ? null : Number(v))} search />
      </div>
    </li>
  );
});

type Props = {
  preview: StatementPreview;
  checked: Set<string>;
  onChecked: Dispatch<SetStateAction<Set<string>>>;
  categories: Record<string, number | null>;
  onCategory: (key: string, id: number | null) => void;
  invoice: string;
  onInvoice: (value: string) => void;
};

/** The rows of the file: what is new comes checked, what the app already has comes unchecked and marked "Já existe". */
export function PreviewStep({ preview, checked, onChecked, categories, onCategory, invoice, onInvoice }: Props) {
  const refs = useRefs();
  const [shown, setShown] = useState(PAGE);
  const rows = preview.rows;
  const options = useMemo(() => {
    const none: SelectOption = { value: NO_CATEGORY, label: "Sem categoria" };
    return { expense: [none, ...categoryOptions(refs.categories, "expense")], income: [none, ...categoryOptions(refs.categories, "income")] };
  }, [refs.categories]);

  const duplicates = rows.filter((r) => r.duplicate).length;
  const totals = statementTotals(rows.filter((r) => checked.has(r.import_key)));
  const allChecked = checked.size === rows.length;

  const toggle = useCallback(
    (key: string, on: boolean) =>
      onChecked((current) => {
        const next = new Set(current);
        if (on) next.add(key);
        else next.delete(key);
        return next;
      }),
    [onChecked],
  );

  const invoiceOptions = useMemo<SelectOption[]>(() => {
    if (!preview.invoice) return [];
    const months = new Set(preview.invoice.months);
    const latest = preview.invoice.months.at(-1);
    if (latest) months.add(addMonths(latest, 1));
    if (preview.invoice.suggested) months.add(preview.invoice.suggested);
    return [{ value: "", label: "Pela data de cada compra" }, ...[...months].sort().map((m) => ({ value: m, label: `Fatura de ${monthLabel(m).toLowerCase()}` }))];
  }, [preview.invoice]);

  return (
    <>
      <div className="rounded-2xl bg-surface-muted px-4 py-3.5">
        <p className="text-[15px] font-semibold text-ink">
          {rows.length - duplicates} {rows.length - duplicates === 1 ? "novo" : "novos"} · {duplicates} já {duplicates === 1 ? "existe" : "existem"}
        </p>
        <p className="num mt-0.5 text-[14px] text-ink-muted">
          Selecionados: entradas <span className="whitespace-nowrap">{formatBRL(totals.income_cents)}</span> · saídas <span className="whitespace-nowrap">{formatBRL(-totals.expense_cents)}</span>
        </p>
      </div>

      {preview.warnings.length ? (
        <ul className="flex flex-col gap-1.5">
          {preview.warnings.map((w) => (
            <li key={w} className="flex items-start gap-2 rounded-xl bg-signal-soft px-3.5 py-2.5 text-[14px] text-signal-text">
              <CircleAlertIcon aria-hidden="true" className="mt-0.5 size-[18px] shrink-0" />
              {w}
            </li>
          ))}
        </ul>
      ) : null}

      {preview.invoice ? (
        <Select
          label="Fatura"
          options={invoiceOptions}
          value={invoice}
          onChange={onInvoice}
          hint={invoice ? "Todos os lançamentos entram nesta fatura, com a data da compra." : "Cada compra entra na fatura da sua data."}
        />
      ) : null}

      <section aria-label="Lançamentos do arquivo">
        <div className="flex items-center gap-2 border-b border-line pb-1.5 sm:gap-3">
          <RowCheck
            checked={allChecked}
            indeterminate={!allChecked && checked.size > 0}
            onChange={(on) => onChecked(on ? new Set(rows.map((r) => r.import_key)) : new Set())}
            label="Selecionar todos"
          />
          <span className="text-[13px] font-semibold text-ink-muted">
            {checked.size} de {rows.length} selecionados
          </span>
          <span className="ml-auto hidden w-[13rem] text-[13px] font-semibold text-ink-muted sm:block">Categoria</span>
          <span className="hidden w-[7.5rem] text-right text-[13px] font-semibold text-ink-muted sm:block">Valor</span>
        </div>
        <ul className="divide-y divide-line">
          {rows.slice(0, shown).map((row) => (
            <Row
              key={row.import_key}
              row={row}
              checked={checked.has(row.import_key)}
              onToggle={toggle}
              category={categories[row.import_key] ?? null}
              onCategory={onCategory}
              options={row.amount_cents > 0 ? options.income : options.expense}
            />
          ))}
        </ul>
        {rows.length > shown ? (
          <div className="flex justify-center pt-3">
            <Button size="sm" onClick={() => setShown((n) => n + PAGE)}>
              Mostrar mais ({rows.length - shown} restantes)
            </Button>
          </div>
        ) : null}
        {preview.skipped ? <p className="pt-3 text-[13px] text-ink-muted">Linhas de saldo e totais do arquivo ficaram de fora.</p> : null}
      </section>
    </>
  );
}
