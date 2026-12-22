"use client";

import { DatePicker, parseDate, type DateValue } from "@ark-ui/react/date-picker";
import { CalendarIcon, ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon } from "@/components/icons";
import { today as todayIn } from "@internationalized/date";
import { useId, useRef, useState } from "react";
import { cx } from "@/lib/cx";
import { maskDate, parseTypedDate, toTyped } from "@/lib/date-text";
import { Portal } from "@ark-ui/react/portal";
import { errorClasses, fieldBoxClasses, hintClasses, labelClasses, panelClasses } from "./fieldStyles";

// Ported from my-hotel's DataLuma (Ark UI date picker), with this app's tokens.
// Adds controlled values plus the month and year pickers used by the period filters (Dashboard, Recebimentos, Resumo do ano).

const TZ = "America/Sao_Paulo";

const readIso = (text?: string | null) => {
  if (!text) return undefined;
  try {
    return parseDate(text);
  } catch {
    return undefined;
  }
};

const longMonth = (d: DateValue) => d.toDate(TZ).toLocaleDateString("pt-BR", { month: "long" });
const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const root = { locale: "pt-BR", timeZone: TZ, positioning: { placement: "bottom-start" as const, gutter: 6 } };

const iconButton = "grid size-8 shrink-0 place-items-center rounded-lg text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink disabled:pointer-events-none disabled:opacity-40";
const headButton = "inline-flex h-8 items-center gap-1 rounded-lg px-2 text-[13px] font-bold text-ink hover:bg-surface-muted";
const gridCell = "flex h-10 w-full items-center justify-center rounded-lg text-[13px] font-medium text-ink transition-colors hover:bg-surface-muted data-[selected]:bg-accent data-[selected]:text-on-accent data-[disabled]:opacity-40";

function Arrows({ prev, next }: { prev: string; next: string }) {
  return (
    <DatePicker.ViewControl className="absolute top-3 right-3 flex gap-0.5">
      <DatePicker.PrevTrigger className={iconButton} aria-label={prev}>
        <ChevronLeftIcon className="size-[18px]" />
      </DatePicker.PrevTrigger>
      <DatePicker.NextTrigger className={iconButton} aria-label={next}>
        <ChevronRightIcon className="size-[18px]" />
      </DatePicker.NextTrigger>
    </DatePicker.ViewControl>
  );
}

function DayView() {
  return (
    <DatePicker.View view="day" className="relative p-3">
      <Arrows prev="Mês anterior" next="Próximo mês" />
      <DatePicker.Context>
        {(api) => {
          const now = todayIn(TZ);
          return (
            <>
              <div className="mb-2 flex h-8 items-center">
                <button type="button" className={headButton} onClick={() => api.setView("month")}>
                  {capitalize(longMonth(api.visibleRange.start))}
                  <ChevronDownIcon className="size-[18px] text-ink-subtle" />
                </button>
                <button type="button" className={cx(headButton, "tabular-nums")} onClick={() => api.setView("year")}>
                  {api.visibleRange.start.year}
                  <ChevronDownIcon className="size-[18px] text-ink-subtle" />
                </button>
              </div>
              <DatePicker.Table className="w-full border-collapse">
                <DatePicker.TableHead>
                  <DatePicker.TableRow>
                    {api.weekDays.map((d, i) => (
                      <DatePicker.TableHeader key={i} className="h-8 text-[11.5px] font-medium text-ink-subtle">
                        {capitalize(d.short.replace(".", ""))}
                      </DatePicker.TableHeader>
                    ))}
                  </DatePicker.TableRow>
                </DatePicker.TableHead>
                <DatePicker.TableBody>
                  {api.weeks.map((week, i) => (
                    <DatePicker.TableRow key={i}>
                      {week.map((day, j) => (
                        <DatePicker.TableCell key={j} value={day} className="p-0.5">
                          <DatePicker.TableCellTrigger className="tabular-nums relative mx-auto flex size-9 items-center justify-center rounded-lg text-[13px] text-ink transition-colors hover:bg-surface-muted data-[outside-range]:invisible data-[selected]:bg-accent data-[selected]:font-semibold data-[selected]:text-on-accent">
                            {day.day}
                            {day.compare(now) === 0 ? <span aria-hidden="true" className="absolute bottom-1.5 size-1 rounded-full bg-ink-subtle" /> : null}
                          </DatePicker.TableCellTrigger>
                        </DatePicker.TableCell>
                      ))}
                    </DatePicker.TableRow>
                  ))}
                </DatePicker.TableBody>
              </DatePicker.Table>
              <div className="mt-2 flex justify-center border-t border-line pt-2">
                <button
                  type="button"
                  className="h-8 rounded-lg px-4 text-[13.5px] font-semibold text-accent-text hover:bg-accent-soft"
                  onClick={() => {
                    api.setValue([now]);
                    api.setOpen(false);
                  }}
                >
                  Hoje
                </button>
              </div>
            </>
          );
        }}
      </DatePicker.Context>
    </DatePicker.View>
  );
}

function MonthView() {
  return (
    <DatePicker.View view="month" className="relative p-3">
      <Arrows prev="Ano anterior" next="Próximo ano" />
      <DatePicker.Context>
        {(api) => (
          <>
            <div className="mb-2 flex h-8 items-center">
              <button type="button" className={cx(headButton, "tabular-nums")} onClick={() => api.setView("year")}>
                {api.visibleRange.start.year}
                <ChevronDownIcon className="size-[18px] text-ink-subtle" />
              </button>
            </div>
            <DatePicker.Table className="w-full border-collapse">
              <DatePicker.TableBody>
                {api.getMonthsGrid({ columns: 3, format: "short" }).map((row, i) => (
                  <DatePicker.TableRow key={i}>
                    {row.map((m, j) => (
                      <DatePicker.TableCell key={j} value={m.value} className="p-0.5">
                        <DatePicker.TableCellTrigger className={gridCell}>{capitalize(m.label.replace(".", ""))}</DatePicker.TableCellTrigger>
                      </DatePicker.TableCell>
                    ))}
                  </DatePicker.TableRow>
                ))}
              </DatePicker.TableBody>
            </DatePicker.Table>
          </>
        )}
      </DatePicker.Context>
    </DatePicker.View>
  );
}

function YearView() {
  return (
    <DatePicker.View view="year" className="relative p-3">
      <Arrows prev="Anos anteriores" next="Próximos anos" />
      <DatePicker.Context>
        {(api) => (
          <>
            <p className="tabular-nums mb-2 flex h-8 items-center px-2 text-[13px] font-bold">
              {api.getDecade().start} – {api.getDecade().end}
            </p>
            <DatePicker.Table className="w-full border-collapse">
              <DatePicker.TableBody>
                {api.getYearsGrid({ columns: 3 }).map((row, i) => (
                  <DatePicker.TableRow key={i}>
                    {row.map((y, j) => (
                      <DatePicker.TableCell key={j} value={y.value} className="p-0.5">
                        <DatePicker.TableCellTrigger className={cx(gridCell, "tabular-nums")}>{y.label}</DatePicker.TableCellTrigger>
                      </DatePicker.TableCell>
                    ))}
                  </DatePicker.TableRow>
                ))}
              </DatePicker.TableBody>
            </DatePicker.Table>
          </>
        )}
      </DatePicker.Context>
    </DatePicker.View>
  );
}

function Panel({ views }: { views: ("day" | "month" | "year")[] }) {
  return (
    <Portal>
      <DatePicker.Positioner>
        <DatePicker.Content className={cx(panelClasses, "w-[312px]")}>
          {views.includes("day") ? <DayView /> : null}
          {views.includes("month") ? <MonthView /> : null}
          {views.includes("year") ? <YearView /> : null}
        </DatePicker.Content>
      </DatePicker.Positioner>
    </Portal>
  );
}

type DateFieldProps = {
  label: string;
  /** YYYY-MM-DD or empty. */
  value?: string | null;
  onChange?: (iso: string) => void;
  required?: boolean;
  hint?: string;
  error?: string;
  disabled?: boolean;
  name?: string;
  className?: string;
};

/** Single date: clicking the field opens the calendar right below it, and typing (digits only, slashes are added) keeps working. */
export function DateField({ label, value, onChange, required, hint, error, disabled, name, className }: DateFieldProps) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const current = readIso(value);
  const [text, setText] = useState(toTyped(current));
  const [open, setOpen] = useState(false);
  const [invalid, setInvalid] = useState(false);
  /** Day the calendar is on: follows the typed date, the arrows and the month and year pickers. */
  const [focused, setFocused] = useState<DateValue>(() => current ?? todayIn(TZ));

  // Keep the typed text in step when the parent changes the value (form reset, editing another row).
  const [syncedValue, setSyncedValue] = useState(value);
  if (value !== syncedValue) {
    setSyncedValue(value);
    if (current) setFocused(current);
    const typed = parseTypedDate(text);
    if (!(typed && current && typed.compare(current) === 0)) setText(toTyped(current));
  }

  function pick(d: DateValue | undefined) {
    setText(toTyped(d));
    setInvalid(false);
    onChange?.(d?.toString() ?? "");
  }

  /** The picker moves the focus to the selected day when it opens; opened from the field, the focus goes back so typing works. */
  function openFromField() {
    if (open) return;
    setOpen(true);
    requestAnimationFrame(() => requestAnimationFrame(() => input.current?.focus({ preventScroll: true })));
  }

  /** Closing by a day, "Hoje" or Esc leaves the focus nowhere, outside the dialog; it returns to the field. */
  function changeOpen(next: boolean) {
    setOpen(next);
    if (next) return;
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const active = document.activeElement;
        if (!active || active === document.body || active.closest('[data-scope="date-picker"][data-part="content"]')) input.current?.focus({ preventScroll: true });
      }),
    );
  }

  function type(raw: string) {
    const masked = maskDate(raw);
    setText(masked);
    if (masked.length === 10) {
      const d = parseTypedDate(masked);
      setInvalid(!d);
      if (d) onChange?.(d.toString());
    } else {
      setInvalid(false);
      if (!masked) onChange?.("");
    }
  }

  const message = error ?? (invalid ? "Data inválida. Use dd/mm/aaaa." : undefined);

  return (
    <DatePicker.Root
      {...root}
      closeOnSelect
      open={open}
      onOpenChange={(d) => changeOpen(d.open)}
      focusedValue={focused}
      onFocusChange={(d) => setFocused(d.focusedValue)}
      value={current ? [current] : []}
      onValueChange={(d) => pick(d.value[0])}
      disabled={disabled}
      invalid={Boolean(message)}
      className={className}
    >
      <div className="mb-1.5 flex min-h-6 items-center">
        <label htmlFor={id} className={labelClasses}>
          {label}
          {required ? <span className="text-ink-subtle"> *</span> : null}
        </label>
      </div>
      <DatePicker.Control className={fieldBoxClasses({ open, invalid: Boolean(message), className: "flex h-11 items-center gap-2 pr-1.5 pl-3.5" })}>
        {/* data-part: the picker treats a click here as inside, so it does not close the calendar. */}
        <input
          ref={input}
          id={id}
          data-part="input"
          className="h-full min-w-0 flex-1 bg-transparent text-sm tabular-nums outline-none placeholder:text-ink-subtle max-sm:text-base"
          inputMode="numeric"
          autoComplete="off"
          placeholder="dd/mm/aaaa"
          value={text}
          required={required}
          disabled={disabled}
          aria-invalid={Boolean(message) || undefined}
          onChange={(e) => type(e.currentTarget.value)}
          onClick={openFromField}
          onKeyDown={(e) => {
            if (e.key === "Tab" || e.key === "Enter") setOpen(false);
            if (e.key === "ArrowDown") setOpen(true);
          }}
          onBlur={() => text && text.length < 10 && setInvalid(true)}
        />
        <DatePicker.Trigger className={cx(iconButton, "size-8 max-sm:size-9")} aria-label="Abrir calendário">
          <CalendarIcon className="size-5" />
        </DatePicker.Trigger>
      </DatePicker.Control>
      <Panel views={["day", "month", "year"]} />
      {name ? <input type="hidden" name={name} value={current?.toString() ?? ""} /> : null}
      {message ? <p className={cx(errorClasses, "mt-1.5")}>{message}</p> : hint ? <p className={cx(hintClasses, "mt-1.5")}>{hint}</p> : null}
    </DatePicker.Root>
  );
}


