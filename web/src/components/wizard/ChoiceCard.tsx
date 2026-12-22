import { useId, type ReactNode } from "react";
import type { IconType } from "@/components/icons";
import { CheckMark, RadioMark } from "@/components/ui/Marks";
import { cx } from "@/lib/cx";

type Props = {
  /** Same for every card of the group. */
  name: string;
  /** One of several that can be picked together: a checkbox instead of a radio. */
  multiple?: boolean;
  icon: IconType;
  title: string;
  description: string;
  tag?: string;
  checked?: boolean;
  disabled?: boolean;
  onSelect?: () => void;
  /** Fields of this choice, shown while it is picked. */
  children?: ReactNode;
};

/** One option of a radio group (or of a checkbox group, with `multiple`), with the fields it needs right below. */
export function ChoiceCard({ name, multiple = false, icon: Icon, title, description, tag, checked = false, disabled = false, onSelect, children }: Props) {
  const id = useId();
  return (
    <div className={cx("rounded-2xl border bg-surface transition-[border-color,box-shadow] duration-200", checked ? "border-accent ring-3 ring-accent/10" : "border-line", !checked && !disabled && "hover:border-line-strong")}>
      <label
        className={cx(
          "relative flex items-center gap-3.5 rounded-2xl p-4 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus",
          disabled ? "cursor-not-allowed" : "cursor-pointer",
        )}
      >
        <input
          type={multiple ? "checkbox" : "radio"}
          name={name}
          className="sr-only"
          checked={checked}
          disabled={disabled}
          onChange={() => onSelect?.()}
          aria-labelledby={`${id}-title`}
          aria-describedby={cx(tag && `${id}-tag`, `${id}-text`)}
        />
        <span
          aria-hidden="true"
          className={cx("grid size-11 shrink-0 place-items-center rounded-full transition-colors duration-200", checked ? "bg-accent-soft text-accent-text" : "bg-surface-muted text-ink-muted", disabled && "opacity-60")}
        >
          <Icon className="size-[22px]" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span id={`${id}-title`} className={cx("text-[15.5px] leading-6 font-semibold", disabled ? "text-ink-muted" : "text-ink")}>
              {title}
            </span>
            {tag ? (
              <span
                id={`${id}-tag`}
                className={cx("rounded-full px-2.5 py-0.5 text-[12.5px] leading-5 font-semibold", disabled ? "bg-surface-muted text-ink-muted" : "bg-accent-soft text-accent-text")}
              >
                {tag}
              </span>
            ) : null}
          </span>
          <span id={`${id}-text`} className="mt-0.5 block text-[14px] leading-5 text-ink-muted">
            {description}
          </span>
        </span>
        {disabled ? null : multiple ? <CheckMark checked={checked} /> : <RadioMark checked={checked} />}
      </label>
      {checked && children ? <div className="yv-rise flex flex-col gap-4 px-4 pt-1 pb-4">{children}</div> : null}
    </div>
  );
}
