import { useId, type InputHTMLAttributes, type ReactNode } from "react";
import { cx } from "@/lib/cx";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "size"> & {
  /** What the box says. Links inside it work as usual. */
  children: ReactNode;
  /** Visual size of the box in px. */
  boxSize?: number;
};

/**
 * A real checkbox (native input, label, keyboard, form value) whose box draws its check in 160 ms. Controlled with
 * `checked` and `onChange`, or uncontrolled inside a form. With reduced motion the check just appears.
 */
export function Checkbox({ children, boxSize = 22, className, id, ...input }: Props) {
  const fallback = useId();
  const inputId = id ?? fallback;
  return (
    <label htmlFor={inputId} className={cx("group flex items-start gap-3", input.disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer", className)}>
      <span className="relative mt-px inline-flex shrink-0" style={{ width: boxSize, height: boxSize }}>
        <input id={inputId} type="checkbox" className="peer absolute inset-0 z-10 m-0 size-full cursor-[inherit] opacity-0" {...input} />
        <span
          aria-hidden="true"
          className={cx(
            "grid size-full place-items-center rounded-[7px] border-[1.5px] border-line-strong bg-surface transition-[background-color,border-color,transform] duration-150 motion-reduce:transition-none",
            "group-hover:border-ink-subtle peer-checked:border-accent peer-checked:bg-accent peer-active:scale-90 motion-reduce:peer-active:scale-100",
            "peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus",
            "[&_path]:[stroke-dasharray:20] [&_path]:[stroke-dashoffset:20] [&_path]:transition-[stroke-dashoffset] [&_path]:duration-150 [&_path]:ease-out motion-reduce:[&_path]:transition-none",
            "peer-checked:[&_path]:[stroke-dashoffset:0] peer-checked:[&_path]:delay-50 motion-reduce:peer-checked:[&_path]:delay-0",
          )}
        >
          <svg viewBox="0 0 20 20" fill="none" className="size-[72%]">
            <path d="m4.5 10.5 3.6 3.6 7.4-8" stroke="var(--color-on-accent)" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
      </span>
      <span className="min-w-0 flex-1">{children}</span>
    </label>
  );
}
