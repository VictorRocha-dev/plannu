"use client";

import Link from "next/link";
import { useEffect } from "react";
import { YelNotice } from "@/components/common/YelNotice";
import { Button, buttonClasses } from "@/components/ui/Button";

/** A page that failed to load, or the server did not answer: Yel, a short kind message, "Tentar de novo" first and the way home. The details stay in the server log. */
export default function PageError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => console.error(error), [error]);
  const digest = error instanceof Error && "digest" in error ? String((error as { digest?: unknown }).digest ?? "") : "";
  return (
    <YelNotice
      title="Não foi possível abrir esta página"
      text="Algo deu errado do nosso lado, ou o servidor ainda não respondeu. Seus dados continuam guardados. Tente de novo em instantes."
      footnote={digest ? `Código: ${digest}` : undefined}
    >
      <Button variant="primary" onClick={() => retry()}>
        Tentar de novo
      </Button>
      <Link href="/" className={buttonClasses("secondary")}>
        Ir para o início
      </Link>
    </YelNotice>
  );
}
