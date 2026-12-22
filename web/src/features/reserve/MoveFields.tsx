import { WITHDRAW_REASONS, type WithdrawReason } from "@/domain/reserve";
import { cx } from "@/lib/cx";
import { REASONS } from "./reasons";
import { shortMoney } from "./status";

// Pieces of the Guardar and Resgatar dialogs. The amount and the details are in components/finance/MoveFields.

const QUICK_AMOUNTS = [10000, 20000, 50000];

/** One line of common amounts and the one of the plan. Picking one replaces what was typed. */
export function QuickAmounts({ monthly, value, onPick }: { monthly: number; value: number | null; onPick: (cents: number) => void }) {
  const amounts = [...QUICK_AMOUNTS.filter((cents) => cents !== monthly), ...(monthly > 0 ? [monthly] : [])];
  return (
    <div role="group" aria-label="Valores prontos" className="-mx-6 overflow-x-auto px-6 py-1 [scrollbar-width:none]">
      <div className="mx-auto flex w-max gap-1.5 sm:gap-2">
        {amounts.map((cents) => (
          <button
            key={cents}
            type="button"
            aria-pressed={value === cents}
            onClick={() => onPick(cents)}
            className={cx(
              "num h-9 rounded-full px-2.5 text-[13.5px] font-medium whitespace-nowrap transition-colors max-sm:h-10 sm:px-3.5",
              value === cents ? "bg-accent-soft text-accent-text" : "bg-surface-muted text-ink-muted hover:text-ink",
            )}
          >
            {cents === monthly ? "Plano: " : null}
            {shortMoney(cents)}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Optional: pressing the chosen one again clears it. */
export function Reasons({ value, onChange }: { value: WithdrawReason | null; onChange: (reason: WithdrawReason | null) => void }) {
  return (
    <div role="group" aria-label="Motivo do resgate" className="grid grid-cols-3 gap-2">
      {WITHDRAW_REASONS.map((key) => {
        const { label, icon: Glyph } = REASONS[key];
        const active = key === value;
        return (
          <button
            key={key}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(active ? null : key)}
            className={cx(
              "flex min-h-11 items-center justify-center gap-2 rounded-xl border px-2 text-[14px] font-medium text-ink transition-colors max-[360px]:flex-col max-[360px]:py-2",
              active ? "border-accent bg-surface ring-3 ring-accent/10" : "border-line bg-surface hover:border-line-strong hover:bg-surface-muted",
            )}
          >
            <Glyph aria-hidden="true" variant={active ? "bold" : "linear"} className={cx("size-5", active && "text-accent-text")} />
            {label}
          </button>
        );
      })}
    </div>
  );
}
