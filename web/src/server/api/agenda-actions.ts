"use server";

import type { IsoDate } from "@/domain/dates";
import type { ActionResult } from "../actions";
import { apiWrite } from "./action";
import { deleteAppointment, saveAppointment, setAppointmentDone, type AppointmentInput } from "./agenda";

// Server actions of the Agenda over the Spring API. Same names and answers as appointments-actions.ts, with string ids.

export async function saveAppointmentAction(input: AppointmentInput, id?: string): Promise<ActionResult<string>> {
  return apiWrite(() => saveAppointment(input, id));
}
export async function setAppointmentDoneAction(id: string, date: IsoDate, done: boolean): Promise<ActionResult<void>> {
  return apiWrite(() => setAppointmentDone(id, date, done));
}
export async function deleteAppointmentAction(id: string): Promise<ActionResult<void>> {
  return apiWrite(() => deleteAppointment(id));
}
