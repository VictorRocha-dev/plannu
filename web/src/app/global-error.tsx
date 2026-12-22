"use client";

import { useEffect } from "react";
import { YelScene } from "@/components/brand/YelScene";
import "./globals.css";

/** The root layout itself failed: a whole document of its own, in the app's colors (light theme: no script runs here). */
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <head>
        <title>Plannu</title>
      </head>
      <body className="bg-page font-sans text-ink">
        <main className="flex min-h-dvh items-center justify-center px-5">
          <section className="flex w-full max-w-md flex-col items-center rounded-3xl border border-line bg-surface p-7 text-center">
            <YelScene variant="error" size={140} />
            <h1 className="mt-3 text-[20px] font-semibold tracking-tight">O Plannu não abriu</h1>
            <p className="mt-2 text-[14.5px] leading-relaxed text-ink-muted">Algo deu errado do nosso lado. Seus dados continuam guardados. Tente de novo em instantes.</p>
            <div className="mt-6 flex flex-wrap justify-center gap-2">
              <button type="button" onClick={() => retry()} className="h-11 rounded-xl bg-accent px-5 text-[14.5px] font-semibold text-on-accent hover:bg-accent-hover">
                Tentar de novo
              </button>
              {/* A full reload: the client router may be what broke. */}
              {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
              <a href="/" className="inline-flex h-11 items-center rounded-xl border border-line px-5 text-[14.5px] font-semibold text-ink hover:bg-surface-muted">
                Ir para o início
              </a>
            </div>
          </section>
        </main>
      </body>
    </html>
  );
}
