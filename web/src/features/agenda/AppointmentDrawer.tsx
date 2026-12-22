"use client";

import { Dialog as ArkDialog } from "@ark-ui/react/dialog";
import { Portal } from "@ark-ui/react/portal";
import { XIcon } from "@/components/icons";
import { useEffect, useId, useState, useTransition, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { DateField } from "@/components/ui/DateField";
import { TextField } from "@/components/ui/Field";
import { notify } from "@/components/ui/Toaster";
import { addDays, type IsoDate } from "@/domain/dates";
import { DEFAULT_TIME, nextWeekday } from "@/domain/quick-add";
import { cx } from "@/lib/cx";
import type { Appointment, AppointmentRepeat } from "@/server/api/agenda";
import { useWriteAccess } from "@/components/ui/WriteAccess";
import { saveAppointmentAction } from "@/server/api/agenda-actions";
import { REPEAT_LABELS } from "./calendar";

export type AppointmentDraft = { date: IsoDate } | { appointment: Appointment };

/** "Novo compromisso" and its edit form: a narrow drawer on the right (full screen on phones). Mount it only while open. */
type DrawerProps = { draft: AppointmentDraft; today: IsoDate; onClose: () => void; onSaved: () => void };

export function AppointmentDrawer(props: DrawerProps) {
  // While the plan is inactive the form never opens: the invitation does.
  const access = useWriteAccess();
  const { onClose } = props;
  useEffect(() => {
    if (!access.readOnly) return;
    access.invite();
    onClose();
  }, [access, onClose]);
  return access.readOnly ? null : <AppointmentForm {...props} />;
}

function AppointmentForm({ draft, today, onClose, onSaved }: DrawerProps) {
  const editing = "appointment" in draft ? draft.appointment : null;
  const formId = useId();
  const titleId = useId();
  const [title, setTitle] = useState(editing?.title ?? "");
  const [location, setLocation] = useState(editing?.location ?? "");
  const [date, setDate] = useState("appointment" in draft ? draft.appointment.date : draft.date);
  const [time, setTime] = useState(editing?.time ?? DEFAULT_TIME);
  const [repeat, setRepeat] = useState<AppointmentRepeat>(editing?.repeat ?? "none");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const shortcuts = [
    ["Hoje", today],
    ["Amanhã", addDays(today, 1)],
    ["Próx. segunda", nextWeekday(today, 1)],
  ] as const;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    start(async () => {
      const r = await saveAppointmentAction({ title, location, date, time, repeat }, editing?.id);
      if (!r.ok) return setError(r.error);
      notify.success(editing ? "Compromisso atualizado." : "Compromisso criado.");
      onSaved();
      onClose();
    });
  };

  return (
    <ArkDialog.Root open onOpenChange={(d) => !d.open && onClose()} initialFocusEl={() => document.getElementById(titleId)} lazyMount unmountOnExit>
      <Portal>
        <ArkDialog.Backdrop className="fixed inset-0 z-50 bg-[var(--yv-overlay)] data-[state=open]:animate-[yv-fade_.2s_ease]" />
        <ArkDialog.Positioner className="fixed inset-0 z-50 flex justify-end sm:p-3.5">
          <ArkDialog.Content className="flex h-full w-full flex-col overflow-clip bg-surface text-ink shadow-overlay outline-none data-[state=open]:animate-[yv-side_.3s_cubic-bezier(.21,1.02,.73,1)] sm:max-w-[27rem] sm:rounded-3xl">
            <header className="flex items-center justify-between gap-3 px-6 pt-5 pb-3">
              <ArkDialog.Title className="text-[20px] font-semibold tracking-tight">{editing ? "Editar compromisso" : "Novo compromisso"}</ArkDialog.Title>
              <ArkDialog.CloseTrigger aria-label="Fechar" className="grid size-10 place-items-center rounded-xl text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink">
                <XIcon aria-hidden="true" className="size-[22px]" />
              </ArkDialog.CloseTrigger>
            </header>

            <form id={formId} onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain px-6 pt-2 pb-6">
              <TextField id={titleId} label="O que é" placeholder="Ex.: Dentista" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} autoComplete="off" />
              <TextField
                label={
                  <>
                    Local <span className="font-normal text-ink-subtle">(opcional)</span>
                  </>
                }
                placeholder="Endereço ou link da reunião"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                maxLength={500}
                autoComplete="off"
              />
              <div>
                <div className="grid grid-cols-2 gap-2">
                  <DateField label="Data" value={date} onChange={setDate} />
                  <TextField label="Hora" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
                </div>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {shortcuts.map(([label, value]) => (
                    <button
                      key={label}
                      type="button"
                      aria-pressed={date === value}
                      onClick={() => setDate(value)}
                      className={cx("h-9 rounded-xl px-3.5 text-[14px] transition-colors max-sm:h-10", date === value ? "bg-accent-soft font-semibold text-accent-text" : "bg-surface-muted font-medium text-ink-muted hover:text-ink")}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <fieldset>
                <legend className="mb-2 text-[14px] font-medium">Repetir</legend>
                <div className="flex flex-wrap gap-2">
                  {(Object.keys(REPEAT_LABELS) as AppointmentRepeat[]).map((value) => (
                    <label
                      key={value}
                      className="flex h-11 cursor-pointer items-center rounded-xl border border-line px-4 text-[14px] font-medium transition-colors hover:border-line-strong has-checked:border-accent has-checked:bg-accent-soft has-checked:font-semibold has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus"
                    >
                      <input type="radio" name={`${formId}-repeat`} className="sr-only" checked={repeat === value} onChange={() => setRepeat(value)} />
                      {REPEAT_LABELS[value]}
                    </label>
                  ))}
                </div>
                {editing && editing.repeat !== "none" ? <p className="mt-2.5 text-[14px] leading-relaxed text-ink-muted">A data é a primeira da série. O que você mudar vale para todas as repetições.</p> : null}
              </fieldset>
              {error ? (
                <p role="alert" className="text-[14px] font-medium text-danger">
                  {error}
                </p>
              ) : null}
            </form>

            <footer className="flex shrink-0 justify-end gap-2 border-t border-line px-6 py-4 max-sm:pb-[max(.875rem,env(safe-area-inset-bottom))]">
              <Button onClick={onClose}>Cancelar</Button>
              <Button type="submit" form={formId} variant="primary" loading={pending}>
                Salvar compromisso
              </Button>
            </footer>
          </ArkDialog.Content>
        </ArkDialog.Positioner>
      </Portal>
    </ArkDialog.Root>
  );
}
