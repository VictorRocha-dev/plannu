"use server";

import type { IsoDate } from "@/domain/dates";
import { writeAction } from "./action-guard";
import { deleteAppointment, saveAppointment, setAppointmentDone, type AppointmentInput } from "./appointments";
import * as v from "./validation";

export async function saveAppointmentAction(input: AppointmentInput, id?: number) {
  return writeAction((q) => saveAppointment(q, v.check(v.appointmentInput, input), v.check(v.optionalId, id)));
}
export async function setAppointmentDoneAction(id: number, date: IsoDate, done: boolean) {
  return writeAction((q) => setAppointmentDone(q, v.check(v.id, id), v.check(v.isoDate, date), v.check(v.flag, done)));
}
export async function deleteAppointmentAction(id: number) {
  return writeAction((q) => deleteAppointment(q, v.check(v.id, id)));
}
