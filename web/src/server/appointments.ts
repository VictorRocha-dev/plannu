import { addDays, monthOf, parseYm, type IsoDate } from "@/domain/dates";
import { occurrenceDate } from "@/domain/schedule";
import { InputError } from "./mutations";
import type { Q } from "./sql";

// Appointments of the Agenda: one row per series, occurrences computed on read, and a done mark per occurrence.
// Plain functions over a query helper, like mutations.ts, so tests run them in memory.

export type AppointmentRepeat = "none" | "weekly" | "monthly" | "yearly";

export type Appointment = {
  id: number;
  title: string;
  location: string | null;
  /** First occurrence. */
  date: IsoDate;
  /** HH:MM. */
  time: string;
  repeat: AppointmentRepeat;
};

export type AppointmentOccurrence = Appointment & { occurrence_date: IsoDate; done: boolean };

export type AppointmentInput = { title: string; location?: string | null; date: IsoDate; time: string; repeat: AppointmentRepeat };

const COLUMNS = "id, title, location, date, time, repeat";
const REPEATS: AppointmentRepeat[] = ["none", "weekly", "monthly", "yearly"];

/** Dates of an appointment between `from` and `to` (inclusive). Monthly and yearly keep the day, clamped to the month. */
export function occurrencesBetween(appointment: Pick<Appointment, "date" | "repeat">, from: IsoDate, to: IsoDate): IsoDate[] {
  const { date, repeat } = appointment;
  if (repeat === "none") return date >= from && date <= to ? [date] : [];
  const out: IsoDate[] = [];
  for (let i = firstIndex(date, repeat, from); ; i++) {
    const d = occurrenceDate(date, repeat, i);
    if (d > to) return out;
    if (d >= from) out.push(d);
  }
}

/** An index at or just before the first occurrence on or after `from`, so old series don't loop from their start. */
function firstIndex(date: IsoDate, repeat: Exclude<AppointmentRepeat, "none">, from: IsoDate) {
  if (from <= date) return 0;
  if (repeat === "weekly") return Math.floor((Date.parse(from) - Date.parse(date)) / (7 * 86_400_000));
  const [a, b] = [parseYm(monthOf(date)), parseYm(monthOf(from))];
  const months = (b.year - a.year) * 12 + b.month - a.month;
  return Math.floor(months / (repeat === "yearly" ? 12 : 1));
}

export async function listAppointments(q: Q, from: IsoDate, to: IsoDate): Promise<AppointmentOccurrence[]> {
  const rows = await q.all<Appointment>(`SELECT ${COLUMNS} FROM appointments WHERE date <= ? AND (repeat <> 'none' OR date >= ?) ORDER BY id`, [to, from]);
  const marks = await q.all<{ appointment_id: number; date: IsoDate }>("SELECT appointment_id, date FROM appointment_done WHERE date BETWEEN ? AND ?", [from, to]);
  const done = new Set(marks.map((m) => `${m.appointment_id}|${m.date}`));
  return rows
    .flatMap((a) => occurrencesBetween(a, from, to).map((date) => ({ ...a, occurrence_date: date, done: done.has(`${a.id}|${date}`) })))
    .sort((a, b) => a.occurrence_date.localeCompare(b.occurrence_date) || a.time.localeCompare(b.time));
}

const isDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && addDays(value, 0) === value;

function validate(input: AppointmentInput) {
  if (!input.title.trim()) throw new InputError("Informe o que é o compromisso.");
  if (!isDate(input.date)) throw new InputError("Data inválida.");
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(input.time)) throw new InputError("Hora inválida.");
  if (!REPEATS.includes(input.repeat)) throw new InputError("Repetição inválida.");
}

async function find(q: Q, id: number): Promise<Appointment> {
  const row = await q.get<Appointment>(`SELECT ${COLUMNS} FROM appointments WHERE id = ?`, [id]);
  if (!row) throw new InputError("Compromisso não encontrado.");
  return row;
}

/** Creates an appointment, or updates the whole series when `id` is given. Returns the id. */
export async function saveAppointment(q: Q, input: AppointmentInput, id?: number): Promise<number> {
  validate(input);
  const values = [input.title.trim(), input.location?.trim() || null, input.date, input.time, input.repeat];
  if (id === undefined) return (await q.run("INSERT INTO appointments (title, location, date, time, repeat) VALUES (?, ?, ?, ?, ?)", values)).lastInsertRowid;

  const before = await find(q, id);
  await q.run("UPDATE appointments SET title = ?, location = ?, date = ?, time = ?, repeat = ? WHERE id = ?", [...values, id]);
  if (before.date !== input.date || before.repeat !== input.repeat) await realignDone(q, before, input);
  return id;
}

/** After a date or repeat change: a single appointment carries its done mark; a series drops the marks on dates it no longer has. */
async function realignDone(q: Q, before: Appointment, after: AppointmentInput) {
  if (before.repeat === "none") {
    await q.run("UPDATE appointment_done SET date = ? WHERE appointment_id = ?", [after.date, before.id]);
    return;
  }
  const marks = await q.all<{ date: IsoDate }>("SELECT date FROM appointment_done WHERE appointment_id = ?", [before.id]);
  for (const { date } of marks) {
    if (!occurrencesBetween(after, date, date).length) await q.run("DELETE FROM appointment_done WHERE appointment_id = ? AND date = ?", [before.id, date]);
  }
}

/** Marks one occurrence as done or pending again; the other dates of the series stay as they are. */
export async function setAppointmentDone(q: Q, id: number, date: IsoDate, done: boolean) {
  const appointment = await find(q, id);
  if (!isDate(date) || !occurrencesBetween(appointment, date, date).length) throw new InputError("Este compromisso não acontece nessa data.");
  if (done) await q.run("INSERT OR IGNORE INTO appointment_done (appointment_id, date) VALUES (?, ?)", [id, date]);
  else await q.run("DELETE FROM appointment_done WHERE appointment_id = ? AND date = ?", [id, date]);
}

/** Deletes the appointment with all its occurrences. */
export async function deleteAppointment(q: Q, id: number) {
  await find(q, id);
  // Explicit: foreign keys are a per-connection setting, so the cascade is not guaranteed inside a transaction.
  await q.run("DELETE FROM appointment_done WHERE appointment_id = ?", [id]);
  await q.run("DELETE FROM appointments WHERE id = ?", [id]);
}
