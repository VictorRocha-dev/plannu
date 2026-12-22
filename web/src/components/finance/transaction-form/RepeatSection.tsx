"use client";

import { Menu } from "@ark-ui/react/menu";
import { Portal } from "@ark-ui/react/portal";
import { ChevronDownIcon, CheckIcon, InfoIcon } from "@/components/icons";
import { panelClasses } from "@/components/ui/fieldStyles";
import { Select } from "@/components/ui/Select";
import { installmentAmounts, type InstallmentValue } from "@/domain/installments";
import { formatBRL } from "@/domain/money";
import { PERIODICITY_LABELS, type Periodicity } from "@/domain/schedule";

export type Repeat = { mode: "none" | "fixed" | "installment"; count: number; periodicity: Periodicity; value: InstallmentValue };
export const NO_REPEAT: Repeat = { mode: "none", count: 2, periodicity: "monthly", value: "total" };

const PERIOD_OPTIONS = (Object.keys(PERIODICITY_LABELS) as Periodicity[]).map((p) => ({ value: p, label: PERIODICITY_LABELS[p] }));
const INSTALLMENT_OPTIONS = Array.from({ length: 119 }, (_, i) => ({ value: String(i + 2), label: String(i + 2) }));

/** "Lançamento fixo" or "parcelado", with the installments that will be written. */
export function RepeatSection({ repeat, onChange, amount }: { repeat: Repeat; onChange: (repeat: Repeat) => void; /** Typed value, in cents. */ amount: number }) {
  const period = <Select label="Período de lançamento" options={PERIOD_OPTIONS} value={repeat.periodicity} onChange={(v) => onChange({ ...repeat, periodicity: v as Periodicity })} />;
  return (
    <div className="flex flex-col gap-3">
      {(["fixed", "installment"] as const).map((mode) => (
        <label key={mode} className="flex w-fit cursor-pointer items-center gap-2.5 text-[14px] font-medium text-ink">
          <input
            type="radio"
            name="repeat"
            checked={repeat.mode === mode}
            onChange={() => onChange({ ...repeat, mode })}
            // A second click on the chosen one turns the repetition off.
            onClick={() => repeat.mode === mode && onChange({ ...repeat, mode: "none" })}
            className="size-[18px] accent-[var(--yv-accent)]"
          />
          {mode === "fixed" ? "Lançamento fixo" : "Lançamento parcelado"}
        </label>
      ))}
      {repeat.mode === "fixed" ? period : null}
      {repeat.mode === "installment" ? (
        <>
          <div className="grid grid-cols-2 gap-3">
            <Select label="Parcelas" options={INSTALLMENT_OPTIONS} value={String(repeat.count)} onChange={(v) => onChange({ ...repeat, count: Number(v) })} />
            {period}
          </div>
          <InstallmentSummary repeat={repeat} onChange={(value) => onChange({ ...repeat, value })} amount={amount} />
        </>
      ) : null}
    </div>
  );
}

const INSTALLMENT_VALUES: { value: InstallmentValue; label: string }[] = [
  { value: "total", label: "O valor digitado é o total" },
  { value: "each", label: "O valor digitado é o da parcela" },
];

function InstallmentSummary({ repeat: { count, value }, onChange, amount }: { repeat: Repeat; onChange: (value: InstallmentValue) => void; amount: number }) {
  const amounts = installmentAmounts(amount, count, value);
  const regular = amounts[count - 1];
  return (
    <div className="flex gap-2.5 rounded-2xl bg-surface-muted px-4 py-3.5 text-[14px] text-ink">
      <InfoIcon aria-hidden="true" className="mt-0.5 size-[18px] shrink-0 text-ink-muted" />
      <div className="min-w-0">
        Serão lançadas {count} parcelas de{" "}
        <Menu.Root positioning={{ placement: "bottom-end", gutter: 6 }} lazyMount unmountOnExit>
          <Menu.Trigger aria-label={`${formatBRL(regular)} por parcela. Mudar o que o valor digitado representa`} className="num inline-flex items-center gap-1 font-semibold whitespace-nowrap">
            <span className="border-b border-dotted border-ink-muted">{formatBRL(regular)}</span>
            <ChevronDownIcon aria-hidden="true" className="size-[18px] text-ink-muted" />
          </Menu.Trigger>
          <Portal>
            <Menu.Positioner>
              <Menu.Content className={`${panelClasses} w-80 p-1.5`}>
                <Menu.RadioItemGroup value={value} onValueChange={(d) => onChange(d.value as InstallmentValue)}>
                  {INSTALLMENT_VALUES.map((option) => {
                    const preview = installmentAmounts(amount, count, option.value);
                    return (
                      <Menu.RadioItem key={option.value} value={option.value} className="flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 outline-none data-[highlighted]:bg-surface-muted">
                        <span className="min-w-0 flex-1">
                          <Menu.ItemText className="block text-[14px] font-medium">{option.label}</Menu.ItemText>
                          <span className="num block text-[12.5px] text-ink-muted">
                            {count}x de {formatBRL(preview[count - 1])}, total de {formatBRL(preview.reduce((sum, cents) => sum + cents, 0))}
                          </span>
                        </span>
                        <Menu.ItemIndicator className="shrink-0 text-accent-text">
                          <CheckIcon aria-hidden="true" className="size-[18px]" />
                        </Menu.ItemIndicator>
                      </Menu.RadioItem>
                    );
                  })}
                </Menu.RadioItemGroup>
              </Menu.Content>
            </Menu.Positioner>
          </Portal>
        </Menu.Root>
        <p className="mt-1 text-[13px] leading-relaxed text-ink-muted">
          {value === "each" ? (
            <>
              O total será de <span className="num">{formatBRL(amount * count)}</span>.
            </>
          ) : amounts[0] !== regular ? (
            <>
              A sobra da divisão será somada à primeira parcela, que fica em <span className="num">{formatBRL(amounts[0])}</span>.
            </>
          ) : (
            "Em caso de divisão não exata, a sobra será somada à primeira parcela."
          )}
        </p>
      </div>
    </div>
  );
}
