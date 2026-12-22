import { ChevronLeftIcon, FolderIcon } from "@/components/icons";
import Link from "next/link";
import type { ReactNode } from "react";
import { pageClasses, panelClasses } from "@/components/layout/Page";
import { cx } from "@/lib/cx";

// Shared pieces of the lists in Configurações and of the Contas and Cartões details.

/** Detail page of one account or card, in one panel: the way back and the main action on top. */
export function RegistryPage({ back, action, children }: { back: { href: string; label: string }; action?: ReactNode; children: ReactNode }) {
  return (
    <div className={pageClasses}>
      {/* Details are made of blocks: on phones a panel around them would only take width. */}
      <section className={cx(panelClasses, "max-sm:border-0 max-sm:bg-transparent max-sm:p-0")}>
        <header className="mb-5 flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-3 max-sm:gap-x-1.5">
          <Link href={back.href} className="-ml-2 flex h-11 items-center gap-2 rounded-xl pr-4 pl-2 text-[15px] font-medium text-ink-muted hover:bg-surface-muted hover:text-ink">
            <ChevronLeftIcon aria-hidden="true" className="size-[22px]" />
            {back.label}
          </Link>
          {action}
        </header>
        {children}
      </section>
    </div>
  );
}

/** Title of a list inside Configurações, whose frame already has the h1. */
export const registryTitleClasses = "text-[17px] leading-6 font-semibold tracking-tight text-ink";

/** List of one tab of Configurações: title and main action on top. */
export function RegistryPanel({ title, action, children }: { title: string; action: ReactNode; children: ReactNode }) {
  return (
    <section className={panelClasses}>
      <header className="mb-5 flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-3 max-sm:gap-x-1.5">
        <h2 className={registryTitleClasses}>{title}</h2>
        {action}
      </header>
      {children}
    </section>
  );
}

type RegistryRowProps = { href: string; mark: ReactNode; name: string; detail: ReactNode; /** Main figure, at the right edge. */ value?: string; valueLabel?: string; archived?: boolean };

/** One account or card: the whole row opens its detail page. */
export function RegistryRow({ href, mark, name, detail, value, valueLabel, archived = false }: RegistryRowProps) {
  return (
    <li className={cx(!archived && "border-b border-line last:border-b-0")}>
      <Link href={href} className={cx("-mx-2 flex items-center gap-4 rounded-2xl px-2 hover:bg-surface-muted sm:-mx-3 sm:px-3", archived ? "py-2.5 opacity-60 hover:opacity-100" : "my-1.5 py-3.5")}>
        {mark}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15.5px] leading-6 font-semibold text-ink">{name}</span>
          <span className="block truncate text-[14px] leading-5 text-ink-muted">{detail}</span>
        </span>
        {value ? (
          <span className="shrink-0 text-right">
            {valueLabel ? <span className="block text-[13px] leading-5 text-ink-muted">{valueLabel}</span> : null}
            <span className="num block text-[15.5px] leading-6 font-semibold text-ink">{value}</span>
          </span>
        ) : null}
      </Link>
    </li>
  );
}

export function ArchivedSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-6">
      <h3 className="mb-2 flex items-center gap-2.5 text-[14.5px] font-medium text-ink-muted">
        <FolderIcon aria-hidden="true" className="size-5" />
        {title}
      </h3>
      <ul>{children}</ul>
    </section>
  );
}

/** Outlined block inside a detail page. */
export const detailBlockClasses = "rounded-3xl border border-line bg-surface p-5 sm:p-7";
export const detailLinkClasses = "relative text-[14px] after:absolute after:-inset-x-2 after:-inset-y-3 sm:after:hidden font-semibold text-accent-text underline decoration-line-strong underline-offset-4 hover:decoration-current";
