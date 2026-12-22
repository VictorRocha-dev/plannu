"use client";

import { useEffect, useRef, useState } from "react";
import { CheckIcon, CopyIcon } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { notify } from "@/components/ui/Toaster";
import { cx } from "@/lib/cx";
import { playFeedback, primeFeedback } from "@/lib/feedback";
import css from "./copy.module.css";

const SHOWN_MS = 2600;

/**
 * Copies a payment code and leaves no doubt about it: the button changes, a notice shows, and there is a short soft sound and a
 * light vibration (both follow "Sons" in the settings).
 */
export function CopyCode({ code, label, copied: copiedLabel, next, variant = "secondary", className }: { code: string; label: string; /** What was copied: "Código copiado". */ copied: string; /** What to do with it now, in the notice. */ next: string; variant?: "primary" | "secondary"; className?: string }) {
  // Counts the copies, so a second click plays the motion again.
  const [times, setTimes] = useState(0);
  const [done, setDone] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const copy = async () => {
    primeFeedback();
    try {
      await navigator.clipboard.writeText(code);
    } catch {
      notify.error("Não foi possível copiar", "Selecione o código na tela e copie à mão.");
      return;
    }
    playFeedback("copied");
    notify.success(copiedLabel, next);
    setTimes((n) => n + 1);
    setDone(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setDone(false), SHOWN_MS);
  };

  return (
    <Button variant={variant} size="lg" onClick={copy} data-copied={done || undefined} className={cx(done && css.ring, className)}>
      <span key={done ? times : "idle"} className={cx("inline-flex items-center gap-2", done && css.done)}>
        {done ? <CheckIcon aria-hidden="true" className="size-5" /> : <CopyIcon aria-hidden="true" className="size-5" />}
        <span aria-live="polite">{done ? copiedLabel : label}</span>
      </span>
    </Button>
  );
}
