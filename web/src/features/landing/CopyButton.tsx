"use client";

import { useEffect, useRef, useState } from "react";
import { CheckIcon, CopyIcon } from "@/components/icons";
import { cx } from "@/lib/cx";

/** Copies `text` to the clipboard; `done` stays true for a moment after it. */
export function useCopy(text: string) {
  const [done, setDone] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setDone(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setDone(false), 2000);
    } catch {
      // No clipboard (an old browser or an insecure address): the command stays selectable in the page.
    }
  };
  return { done, copy };
}

/** Copies `text` and says so for a moment, also to screen readers. */
export function CopyButton({ text, label, className }: { text: string; /** What is being copied, for the accessible name. */ label: string; className?: string }) {
  const { done, copy } = useCopy(text);
  return (
    <button type="button" onClick={copy} aria-label={`Copiar ${label}`} className={cx("inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium text-nav-muted transition-colors hover:bg-nav-hover hover:text-nav-text focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent", className)}>
      {done ? <CheckIcon aria-hidden="true" className="size-4" /> : <CopyIcon aria-hidden="true" className="size-4" />}
      <span aria-live="polite">{done ? "Copiado" : "Copiar"}</span>
    </button>
  );
}
