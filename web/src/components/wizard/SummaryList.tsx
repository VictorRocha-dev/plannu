import type { IconType } from "@/components/icons";
import { Button } from "@/components/ui/Button";

export type SummaryRow = { icon: IconType; label: string; value: string; detail?: string; /** Without it the row cannot be changed from here. */ onEdit?: () => void };

/** The review of a step by step: everything that was chosen, each row one tap away from being changed. */
export function SummaryList({ rows, disabled }: { rows: SummaryRow[]; disabled: boolean }) {
  return (
    <ul className="num divide-y divide-line">
      {rows.map(({ icon: Icon, label, value, detail, onEdit }) => (
        <li key={label} className="flex items-center gap-3.5 py-3.5 first:pt-0">
          <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-full bg-surface-muted text-ink">
            <Icon className="size-[22px]" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[13.5px] leading-5 text-ink-muted">{label}</p>
            <p className="text-[15.5px] leading-6 font-semibold text-ink [overflow-wrap:anywhere]">{value}</p>
            {detail ? <p className="text-[14px] leading-5 text-ink-muted">{detail}</p> : null}
          </div>
          {onEdit ? (
            <Button size="sm" variant="ghost" className="-mr-2 text-accent-text! max-sm:h-11" disabled={disabled} aria-label={`Alterar: ${label}`} onClick={onEdit}>
              Alterar
            </Button>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
