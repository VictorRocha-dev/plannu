import type { ReactNode } from "react";
import { cx } from "@/lib/cx";

/** Frame of every page: beside the side menu, using the whole width. */
export const pageClasses = "yv-rise w-full px-4 py-5 sm:px-6 lg:px-8 lg:py-7";
/** The card that holds a page. */
export const panelClasses = "min-w-0 rounded-3xl border border-line bg-surface p-5 sm:p-7";
/** Page title, inside its card. */
export const pageTitleClasses = "text-[20px] leading-7 font-semibold tracking-tight text-ink";

type PageProps = {
  title: string;
  description?: ReactNode;
  /** Controls aligned to the right of the title (period picker, main action). */
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
};

/** Fluid page, as in my-hotel: title row (title, description, actions) and the content, both full width. */
export function Page({ title, description, actions, children, className }: PageProps) {
  return (
    <div className={cx("yv-rise w-full px-4 py-5 sm:px-5 lg:px-6 2xl:px-8 2xl:py-7", className)}>
      <header className="mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3 2xl:mb-6">
        <div className="min-w-0">
          <h1 className="text-2xl leading-tight font-semibold tracking-tight text-ink 2xl:text-[28px]">{title}</h1>
          {description ? <div className="mt-1 max-w-3xl text-[13.5px] text-ink-muted 2xl:text-sm">{description}</div> : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </header>
      {children}
    </div>
  );
}
