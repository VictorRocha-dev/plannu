import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "@/components/brand/Logo";
import { TERMS_UPDATED_AT, TERMS_VERSION } from "@/config/legal";

/** Frame of the public documents (Termos de uso, Política de privacidade): readable width, light and dark themes. */
export function LegalDocument({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-page text-ink">
      <header className="bg-nav text-nav-text">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-4 px-5 py-4">
          <Link href="/" aria-label="Plannu">
            <Logo height={42} />
          </Link>
          <nav aria-label="Documentos" className="flex gap-4 text-[14px] text-nav-muted">
            <Link href="/termos" className="hover:text-nav-text">
              Termos
            </Link>
            <Link href="/privacidade" className="hover:text-nav-text">
              Privacidade
            </Link>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-5 py-8 sm:py-10">
        <p role="note" className="rounded-xl border border-signal/40 bg-signal-soft px-4 py-3 text-[14px] font-semibold text-signal-text">
          Versão preliminar. Este documento ainda será revisado e pode mudar antes do lançamento.
        </p>
        <article className="mt-6 rounded-3xl border border-line bg-surface p-5 sm:p-8">
          <h1 className="text-[26px] leading-tight font-semibold tracking-tight">{title}</h1>
          <p className="mt-2 text-[13.5px] text-ink-muted">
            Atualizado em {TERMS_UPDATED_AT} · versão {TERMS_VERSION}
          </p>
          <div className="mt-6 space-y-6 text-[15px] leading-relaxed text-ink [&_a]:font-medium [&_a]:text-accent-text [&_a]:underline [&_h2]:text-[17px] [&_h2]:font-semibold [&_h2]:tracking-tight [&_li]:mt-1.5 [&_p]:mt-2 [&_ul]:mt-2 [&_ul]:list-disc [&_ul]:pl-5">
            {children}
          </div>
        </article>
      </main>
    </div>
  );
}
