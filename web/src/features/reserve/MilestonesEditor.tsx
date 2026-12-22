import { PlusIcon, TrashIcon } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Tag } from "@/components/ui/Chip";
import { labelClasses } from "@/components/ui/fieldStyles";
import { IconButton } from "@/components/ui/IconButton";
import { MoneyField } from "@/components/ui/MoneyField";
import { formatBRL } from "@/domain/money";
import { defaultMilestones, MAX_MILESTONES } from "@/domain/reserve";
import { shortMoney } from "./status";
import { isPastTarget, suggestedRows, type StepRow } from "./wizard/milestones";

/** The suggested steps as a list, or one field for each (`rows`). The target is always the last one. */
export function MilestonesEditor({ rows, target, onChange }: { /** Null = the list. */ rows: StepRow[] | null; target: number; onChange: (rows: StepRow[] | null) => void }) {
  const suggested = defaultMilestones(target);
  // Set aside by a smaller target: kept in `rows`, out of sight.
  const shown = rows?.filter((row) => !row.dropped) ?? [];
  const addRow = (list: StepRow[]) => onChange([...list, { key: Math.max(-1, ...list.map((r) => r.key)) + 1, cents: null }]);

  return (
    <fieldset className="min-w-0">
      <legend className={labelClasses}>Etapas</legend>
      {rows === null ? (
        <>
          {suggested.length ? (
            <ol className="num mt-2 flex flex-wrap gap-1.5">
              {suggested.map((cents) => (
                <li key={cents}>
                  <Tag className="bg-surface! text-ink!">{shortMoney(cents)}</Tag>
                </li>
              ))}
            </ol>
          ) : (
            <p className="mt-2 text-[14px] leading-relaxed text-ink-muted">Informe o valor da reserva para ver as etapas.</p>
          )}
          <Button size="sm" className="mt-3" disabled={!target} onClick={() => onChange(suggestedRows(target))}>
            Escolher minhas etapas
          </Button>
        </>
      ) : (
        <>
          <ul className="mt-2 flex flex-col gap-2.5">
            {shown.map((row, i) => (
              <li key={row.key} className="flex items-start gap-2">
                <MoneyField
                  className="flex-1"
                  label={`Etapa ${i + 1}`}
                  hideLabel
                  value={row.cents}
                  onChange={(cents) => onChange(rows.map((r) => (r.key === row.key ? { ...r, cents } : r)))}
                  error={isPastTarget(row, target) ? "A etapa precisa ser menor que o valor da reserva." : null}
                />
                <IconButton label={`Remover etapa ${i + 1}`} icon={TrashIcon} tone="danger" className="mt-0.5" onClick={() => onChange(rows.filter((r) => r.key !== row.key))} />
              </li>
            ))}
            <li className="num flex h-11 items-center justify-between rounded-xl bg-surface px-3.5 text-[14.5px]">
              <span className="text-ink-muted">Última etapa</span>
              <span className="font-semibold text-ink">{formatBRL(target)}</span>
            </li>
          </ul>
          <div className="mt-3">
            <Button size="sm" icon={PlusIcon} disabled={shown.length >= MAX_MILESTONES - 1} onClick={() => addRow(rows)}>
              Adicionar etapa
            </Button>
          </div>
        </>
      )}
    </fieldset>
  );
}
