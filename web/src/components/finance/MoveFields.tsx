import { useId, type ReactNode, type Ref } from "react";
import { DateField } from "@/components/ui/DateField";
import { formatMoneyInput, readTypedMoney } from "@/components/ui/MoneyField";
import { Select, type SelectOption } from "@/components/ui/Select";
import { cx } from "@/lib/cx";

// Pieces of the dialogs that move money: the big amount and the quiet list of details under it.

type AmountFieldProps = {
  label: string;
  value: number | null;
  onChange: (cents: number | null) => void;
  invalid: boolean;
  /** Line that says what the amount does. */
  messageId: string;
  ref: Ref<HTMLInputElement>;
};

/** The amount typed straight on the surface, over a thin line that shows the focus. Digits fill from the cents, as in MoneyField. */
export function AmountField({ label, value, onChange, invalid, messageId, ref }: AmountFieldProps) {
  const id = useId();
  const text = formatMoneyInput(value);
  const tone = invalid ? "border-danger caret-danger" : "border-line-strong caret-accent focus-within:border-accent";
  return (
    <div className="flex max-w-full flex-col items-center">
      <label htmlFor={id} className="text-center text-[17px] leading-6 font-semibold tracking-tight text-ink">
        {label}
      </label>
      <div className={cx("mt-2 flex max-w-full items-baseline gap-2 border-b-2 px-2 pb-1 transition-colors", tone)}>
        <span aria-hidden="true" className="text-[20px] text-ink-muted">
          R$
        </span>
        <input
          ref={ref}
          id={id}
          aria-invalid={invalid || undefined}
          aria-describedby={messageId}
          inputMode="numeric"
          autoComplete="off"
          placeholder="0,00"
          value={text}
          onChange={(e) => onChange(readTypedMoney(e.target.value))}
          style={{ width: `${Math.max(4, text.length)}ch` }}
          className={cx("num min-w-0 bg-transparent leading-[54px] font-semibold tracking-tight text-ink outline-none", text.length > 9 ? "text-[34px]" : "text-[44px]")}
        />
      </div>
    </div>
  );
}

/** Quiet list of details, like a receipt: label on the left, value on the right. */
export const DetailList = ({ children }: { children: ReactNode }) => <div className="divide-y divide-line rounded-2xl bg-surface-muted px-4">{children}</div>;

/** The shared Select laid out as a line of the list. */
export function DetailSelect(props: { label: string; options: SelectOption[]; value: string; onChange: (value: string) => void }) {
  return (
    <Select
      {...props}
      className="flex-row! items-center justify-between gap-3! py-1 [&_label]:font-normal [&_label]:text-ink-muted [&>button]:w-[70%]! [&>button]:justify-end [&>button]:border-0! [&>button]:bg-transparent! [&>button]:px-2! [&>button]:font-medium [&>button>span]:flex-initial!"
    />
  );
}

/** The shared DateField laid out as a line of the list. */
export function DetailDate({ value, onChange }: { value: string; onChange: (iso: string) => void }) {
  return (
    <DateField
      label="Data"
      value={value}
      onChange={onChange}
      className="flex flex-wrap items-center justify-between gap-x-3 py-1 [&_input]:text-right [&_input]:text-[15px]! [&_input]:font-medium max-sm:[&_input]:text-base! [&_label]:font-normal [&_label]:text-ink-muted [&>[data-part=control]]:w-44! [&>[data-part=control]]:border-0! [&>[data-part=control]]:bg-transparent! [&>[data-part=control]]:pr-0! [&>div:first-child]:mb-0! [&>p]:w-full [&>p]:pb-2 [&>p]:text-right"
    />
  );
}
