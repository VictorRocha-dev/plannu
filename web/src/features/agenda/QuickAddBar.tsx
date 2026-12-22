"use client";

import { PlusIcon } from "@/components/icons";
import { useId, useState, useTransition, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { notify } from "@/components/ui/Toaster";
import type { IsoDate } from "@/domain/dates";
import { parseQuickAdd } from "@/domain/quick-add";
import { useWriteGuard } from "@/components/ui/WriteAccess";
import { saveAppointmentAction } from "@/server/api/agenda-actions";
import { longDayLabel } from "./calendar";

/** One line of text → an appointment. The toast says the day and time that were understood. */
export function QuickAddBar({ today, onAdded }: { today: IsoDate; onAdded: () => void }) {
  const id = useId();
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const blocked = useWriteGuard();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (blocked()) return;
    const parsed = parseQuickAdd(text, today);
    if (!parsed.ok) return setError(parsed.error);
    const { value } = parsed;
    start(async () => {
      const r = await saveAppointmentAction(value);
      if (!r.ok) return setError(r.error);
      setText("");
      setError(null);
      onAdded();
      notify.success(value.title, `${longDayLabel(value.date)}, às ${value.time}${value.repeat === "weekly" ? ", toda semana" : ""}`);
    });
  };

  return (
    <form onSubmit={submit} className="print:hidden" noValidate>
      <div className="flex h-[52px] items-center gap-2 rounded-2xl border border-line-strong bg-surface pr-2 pl-4 transition-colors focus-within:border-accent">
        <PlusIcon aria-hidden="true" className="size-5 shrink-0 text-ink-muted" />
        <input
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setError(null);
          }}
          aria-label="Adicionar compromisso rápido"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? id : undefined}
          placeholder={'Adicionar rápido... ex.: "Dentista sexta 14h" ou "Reunião amanhã às 9"'}
          autoComplete="off"
          className="h-full min-w-0 flex-1 bg-transparent px-1 text-[15px] text-ink outline-none max-sm:text-base"
        />
        <Button type="submit" variant="primary" size="sm" loading={pending}>
          Adicionar
        </Button>
      </div>
      {error ? (
        <p id={id} role="alert" className="mt-1.5 px-4 text-[14px] font-medium text-danger">
          {error}
        </p>
      ) : null}
    </form>
  );
}
