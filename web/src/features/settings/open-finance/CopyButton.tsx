"use client";

import { useState } from "react";
import { CheckIcon, CopyIcon } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { notify } from "@/components/ui/Toaster";

/** Copies `value` to the clipboard and says so, in the button and for screen readers. */
export function CopyButton({ value, label, copiedLabel = "Copiado", variant = "soft" }: { value: string; label: string; copiedLabel?: string; variant?: "soft" | "secondary" }) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      notify.error("Não foi possível copiar. Selecione o texto e copie manualmente.");
      return;
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <Button variant={variant} size="sm" onClick={copy}>
      {copied ? <CheckIcon aria-hidden="true" className="size-[18px]" /> : <CopyIcon aria-hidden="true" className="size-[18px]" />}
      <span aria-live="polite">{copied ? copiedLabel : label}</span>
    </Button>
  );
}
