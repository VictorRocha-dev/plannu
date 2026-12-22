import { CreditCardIcon, FileTextIcon, LandmarkIcon, type IconType } from "@/components/icons";
import { cx } from "@/lib/cx";
import { linesOf, SOURCES, type SourceId } from "./statement";

const ICONS: Record<SourceId, IconType> = { account: LandmarkIcon, card: CreditCardIcon, sheet: FileTextIcon };

/** The files the import reads, with the raw lines as the bank wrote them. */
export function OrganizeFiles({ over }: { over: boolean }) {
  return (
    <ul className="flex h-full flex-col gap-3">
      {SOURCES.map((source) => {
        const Icon = ICONS[source.id];
        return (
          <li key={source.id} className={cx("min-w-0 overflow-hidden rounded-2xl border border-line bg-surface p-3.5 transition-opacity duration-500 lg:flex-1", over && "opacity-90")}>
            <div className="flex items-center gap-2.5">
              <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-surface-muted text-ink-muted">
                <Icon aria-hidden="true" size={18} />
              </span>
              <span className="min-w-0 flex-1 truncate text-[14.5px] font-semibold text-ink">{source.name}</span>
              <span className="rounded-md bg-surface-muted px-1.5 py-0.5 font-mono text-[12px] text-ink-muted">{source.file}</span>
            </div>
            <ul className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-1 font-mono text-[12px] leading-[1.4] text-ink-muted">
              {linesOf(source.id).map((line) => (
                <li key={line.id} className="flex justify-between gap-3 whitespace-nowrap">
                  <span className="min-w-0 truncate">{line.raw}</span>
                  <span className="shrink-0">{line.value}</span>
                </li>
              ))}
            </ul>
          </li>
        );
      })}
    </ul>
  );
}
