"use client";

import Link from "next/link";
import { useEffect } from "react";
import { CircleAlertIcon } from "@/components/icons";
import { pageClasses, panelClasses } from "@/components/layout/Page";
import { Button, buttonClasses } from "@/components/ui/Button";

/** A page that failed to load: a short message, "Tentar de novo" and the way home. The details stay in the server log. */
export default function PageError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => console.error(error), [error]);
  const digest = error instanceof Error && "digest" in error ? String((error as { digest?: unknown }).digest ?? "") : "";
  return (
    <div className={pageClasses}>
      <section className={`${panelClasses} mx-auto max-w-xl text-center`}>
        <span aria-hidden="true" className="mx-auto grid size-14 place-items-center rounded-2xl bg-danger-soft text-danger">
          <CircleAlertIcon variant="bold" className="size-7" />
        </span>
        <h1 className="mt-5 text-[20px] font-semibold tracking-tight text-ink">Não foi possível abrir esta página</h1>
        <p className="mt-2 text-[14.5px] leading-relaxed text-ink-muted">Algo deu errado do nosso lado. Seus dados continuam guardados. Tente de novo em instantes.</p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Button variant="primary" onClick={() => retry()}>
            Tentar de novo
          </Button>
          <Link href="/" className={buttonClasses("secondary")}>
            Ir para o início
          </Link>
        </div>
        {digest ? <p className="mt-5 font-mono text-[12px] text-ink-subtle">Código: {digest}</p> : null}
      </section>
    </div>
  );
}
