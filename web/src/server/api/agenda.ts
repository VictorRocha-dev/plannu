import "server-only";
import type { IsoDate } from "@/domain/dates";
import { apiFetch } from "../api-client";
import { query, segment } from "./http";
import type { Schemas } from "./types";

// Appointments of the Agenda from the Spring API. The API works out the occurrences of a repeating one.

export type AppointmentRepeat = "none" | "weekly" | "monthly" | "yearly";

export type Appointment = {
  id: string;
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

/** What GET /appointments answers (OccurrenceResponse in agenda/internal/dto; the contract does not describe it yet). */
type OccurrencePayload = Schemas["AppointmentResponse"] & { occurrenceDate: string; done: boolean };

/** The occurrences between `from` and `to` (inclusive, at most two years), by day and time. */
export async function listAppointments(from: IsoDate, to: IsoDate): Promise<AppointmentOccurrence[]> {
  const rows = await apiFetch<OccurrencePayload[]>(`/appointments${query({ from, to })}`);
  return rows.map((o) => ({
    id: o.id,
    title: o.title,
    location: o.location,
    date: o.date,
    time: o.time,
    repeat: o.repeat.toLowerCase() as AppointmentRepeat,
    occurrence_date: o.occurrenceDate,
    done: o.done,
  }));
}

/** Creates an appointment, or updates the whole series when `id` is given. Returns the id. */
export async function saveAppointment(input: AppointmentInput, id?: string): Promise<string> {
  const body = {
    title: input.title.trim(),
    location: input.location?.trim() || undefined,
    date: input.date,
    time: input.time,
    repeat: input.repeat.toUpperCase() as Schemas["AppointmentRequest"]["repeat"],
  } satisfies Partial<Schemas["AppointmentRequest"]>;
  const saved = await apiFetch<Schemas["AppointmentResponse"]>(id === undefined ? "/appointments" : `/appointments/${segment(id)}`, { method: id === undefined ? "POST" : "PUT", json: body });
  return saved.id;
}

/** Marks one occurrence as done or pending again; the other dates of the series stay as they are. */
export async function setAppointmentDone(id: string, date: IsoDate, done: boolean): Promise<void> {
  await apiFetch(`/appointments/${segment(id)}/occurrences/${segment(date)}`, { method: "PUT", json: { done } satisfies Partial<Schemas["DoneRequest"]> });
}

/** Deletes the appointment with all its occurrences. */
export async function deleteAppointment(id: string): Promise<void> {
  await apiFetch(`/appointments/${segment(id)}`, { method: "DELETE" });
}
