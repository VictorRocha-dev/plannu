import { beforeEach, describe, expect, it } from "vitest";
import { deleteAppointment, listAppointments, occurrencesBetween, saveAppointment, setAppointmentDone, type AppointmentInput } from "@/server/appointments";
import { InputError } from "@/server/mutations";
import { createDb, migrate, sql, type Q } from "@/server/sql";

let q: Q;

beforeEach(async () => {
  const db = createDb(":memory:");
  await migrate(db);
  q = sql(db);
});

const dentist: AppointmentInput = { title: "Dentista", location: "Centro", date: "2026-12-18", time: "14:00", repeat: "none" };
const pilates: AppointmentInput = { title: "Pilates", date: "2026-12-04", time: "18:00", repeat: "weekly" };
const list = async (from = "2026-11-29", to = "2027-01-02") => (await listAppointments(q, from, to)).map((a) => [a.title, a.occurrence_date, a.done]);

describe("occurrencesBetween", () => {
  it("returns a single appointment only inside the range", () => {
    expect(occurrencesBetween(dentist, "2026-12-01", "2026-12-31")).toEqual(["2026-12-18"]);
    expect(occurrencesBetween(dentist, "2026-12-19", "2026-12-31")).toEqual([]);
  });

  it("repeats every week from the first date on", () => {
    expect(occurrencesBetween(pilates, "2026-11-29", "2026-12-31")).toEqual(["2026-12-04", "2026-12-11", "2026-12-18", "2026-12-25"]);
    expect(occurrencesBetween(pilates, "2036-12-01", "2036-12-14")).toEqual(["2036-12-05", "2036-12-12"]);
  });

  it("includes both ends of the range", () => {
    expect(occurrencesBetween(pilates, "2026-12-11", "2026-12-18")).toEqual(["2026-12-11", "2026-12-18"]);
  });

  it("keeps the day of the month, clamped without drifting", () => {
    const rent = { date: "2026-12-31", repeat: "monthly" as const };
    expect(occurrencesBetween(rent, "2027-01-01", "2027-04-30")).toEqual(["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30"]);
    expect(occurrencesBetween(rent, "2027-02-28", "2027-02-28")).toEqual(["2027-02-28"]);
  });

  it("repeats every year, 29/02 on 28/02 in common years", () => {
    const birthday = { date: "2028-02-29", repeat: "yearly" as const };
    expect(occurrencesBetween(birthday, "2029-01-01", "2032-12-31")).toEqual(["2029-02-28", "2030-02-28", "2031-02-28", "2032-02-29"]);
    expect(occurrencesBetween(birthday, "2020-01-01", "2028-01-31")).toEqual([]);
  });
});

describe("appointments", () => {
  it("creates, trims and lists by day and time", async () => {
    await saveAppointment(q, { ...dentist, title: "  Dentista ", location: " " });
    await saveAppointment(q, { ...dentist, title: "Café", time: "08:30" });
    const rows = await listAppointments(q, "2026-12-01", "2026-12-31");
    expect(rows.map((r) => [r.title, r.time, r.location])).toEqual([
      ["Café", "08:30", "Centro"],
      ["Dentista", "14:00", null],
    ]);
  });

  it.each([
    [{ title: " " }, "Informe o que é o compromisso."],
    [{ date: "2026-02-30" }, "Data inválida."],
    [{ date: "2026-13-01" }, "Data inválida."],
    [{ date: "" }, "Data inválida."],
    [{ time: "24:00" }, "Hora inválida."],
    [{ time: "" }, "Hora inválida."],
    [{ repeat: "daily" as never }, "Repetição inválida."],
  ])("rejects %o", async (patch, message) => {
    await expect(saveAppointment(q, { ...dentist, ...patch })).rejects.toThrow(new InputError(message));
  });

  it("marks one occurrence of a series without touching the others", async () => {
    const id = await saveAppointment(q, pilates);
    await setAppointmentDone(q, id, "2026-12-11", true);
    await setAppointmentDone(q, id, "2026-12-11", true);
    expect(await list("2026-12-01", "2026-12-20")).toEqual([
      ["Pilates", "2026-12-04", false],
      ["Pilates", "2026-12-11", true],
      ["Pilates", "2026-12-18", false],
    ]);
    await setAppointmentDone(q, id, "2026-12-11", false);
    expect((await list()).some(([, , done]) => done)).toBe(false);
  });

  it("refuses a done mark on a day without the appointment", async () => {
    const id = await saveAppointment(q, pilates);
    await expect(setAppointmentDone(q, id, "2026-12-12", true)).rejects.toThrow("Este compromisso não acontece nessa data.");
    await expect(setAppointmentDone(q, 999, "2026-12-11", true)).rejects.toThrow("Compromisso não encontrado.");
  });

  it("carries the done mark when a single appointment moves", async () => {
    const id = await saveAppointment(q, dentist);
    await setAppointmentDone(q, id, "2026-12-18", true);
    await saveAppointment(q, { ...dentist, date: "2026-12-19" }, id);
    expect(await list()).toEqual([["Dentista", "2026-12-19", true]]);
  });

  it("keeps only the done marks a changed series still has", async () => {
    const id = await saveAppointment(q, pilates);
    await setAppointmentDone(q, id, "2026-12-04", true);
    await setAppointmentDone(q, id, "2026-12-11", true);
    await saveAppointment(q, { ...pilates, title: "Yoga" }, id);
    expect((await list()).filter(([, , done]) => done)).toHaveLength(2);
    await saveAppointment(q, { ...pilates, repeat: "monthly" }, id);
    expect(await q.all("SELECT date FROM appointment_done")).toEqual([{ date: "2026-12-04" }]);
  });

  it("deletes the whole series and its marks", async () => {
    const id = await saveAppointment(q, pilates);
    await saveAppointment(q, dentist);
    await setAppointmentDone(q, id, "2026-12-11", true);
    await deleteAppointment(q, id);
    expect(await list()).toEqual([["Dentista", "2026-12-18", false]]);
    expect(await q.all("SELECT * FROM appointment_done")).toEqual([]);
    await expect(deleteAppointment(q, id)).rejects.toThrow("Compromisso não encontrado.");
  });

  it("refuses to update a missing appointment", async () => {
    await expect(saveAppointment(q, dentist, 42)).rejects.toThrow("Compromisso não encontrado.");
  });
});
