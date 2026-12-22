import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ apiFetch: vi.fn(), requireUser: vi.fn(), revalidatePath: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("../src/server/billing/access", () => ({ requireWritable: vi.fn(), subscriptionErrorMessage: () => null }));
vi.mock("../src/server/session", () => ({ requireUser: mocks.requireUser, UnauthorizedError: class UnauthorizedError extends Error {} }));
vi.mock("../src/server/api-client", async (importActual) => ({ ...(await importActual<typeof import("../src/server/api-client")>()), apiFetch: mocks.apiFetch }));

import { ApiError } from "../src/server/api-client";
import { deleteAppointment, listAppointments, saveAppointment, setAppointmentDone } from "../src/server/api/agenda";
import { deleteAppointmentAction, saveAppointmentAction, setAppointmentDoneAction } from "../src/server/api/agenda-actions";

const ID = "44444444-4444-4444-8444-444444444444";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireUser.mockResolvedValue({});
});

describe("appointments", () => {
  it("lists the occurrences of a period with lowercase repeats", async () => {
    mocks.apiFetch.mockResolvedValue([
      { id: ID, title: "Dentista", location: null, date: "2026-12-01", time: "14:30", repeat: "WEEKLY", occurrenceDate: "2026-12-08", done: true },
      { id: ID, title: "Dentista", location: "Clínica Sorriso", date: "2026-12-01", time: "14:30", repeat: "NONE", occurrenceDate: "2026-12-01", done: false },
    ]);
    const rows = await listAppointments("2026-11-30", "2027-01-10");
    expect(mocks.apiFetch).toHaveBeenCalledWith("/appointments?from=2026-11-30&to=2027-01-10");
    expect(rows).toEqual([
      { id: ID, title: "Dentista", location: null, date: "2026-12-01", time: "14:30", repeat: "weekly", occurrence_date: "2026-12-08", done: true },
      { id: ID, title: "Dentista", location: "Clínica Sorriso", date: "2026-12-01", time: "14:30", repeat: "none", occurrence_date: "2026-12-01", done: false },
    ]);
  });

  it("creates an appointment and returns its id", async () => {
    mocks.apiFetch.mockResolvedValue({ id: ID });
    expect(await saveAppointment({ title: " Dentista ", location: "  ", date: "2026-12-01", time: "14:30", repeat: "monthly" })).toBe(ID);
    expect(mocks.apiFetch).toHaveBeenCalledWith("/appointments", { method: "POST", json: { title: "Dentista", date: "2026-12-01", time: "14:30", repeat: "MONTHLY" } });
  });

  it("replaces the whole series", async () => {
    mocks.apiFetch.mockResolvedValue({ id: ID });
    expect(await saveAppointment({ title: "Dentista", location: " Clínica ", date: "2026-12-02", time: "09:00", repeat: "none" }, ID)).toBe(ID);
    expect(mocks.apiFetch).toHaveBeenCalledWith(`/appointments/${ID}`, { method: "PUT", json: { title: "Dentista", location: "Clínica", date: "2026-12-02", time: "09:00", repeat: "NONE" } });
  });

  it("marks one occurrence done or pending", async () => {
    mocks.apiFetch.mockResolvedValue(undefined);
    await setAppointmentDone(ID, "2026-12-08", true);
    expect(mocks.apiFetch).toHaveBeenCalledWith(`/appointments/${ID}/occurrences/2026-12-08`, { method: "PUT", json: { done: true } });
    await setAppointmentDone(ID, "2026-12-08", false);
    expect(mocks.apiFetch).toHaveBeenLastCalledWith(`/appointments/${ID}/occurrences/2026-12-08`, { method: "PUT", json: { done: false } });
  });

  it("deletes the appointment", async () => {
    mocks.apiFetch.mockResolvedValue(undefined);
    await deleteAppointment(ID);
    expect(mocks.apiFetch).toHaveBeenCalledWith(`/appointments/${ID}`, { method: "DELETE" });
  });
});

describe("appointment actions", () => {
  it("answer { ok, data } and refresh the pages", async () => {
    mocks.apiFetch.mockResolvedValue({ id: ID });
    expect(await saveAppointmentAction({ title: "Dentista", date: "2026-12-01", time: "14:30", repeat: "none" })).toEqual({ ok: true, data: ID });
    mocks.apiFetch.mockResolvedValue(undefined);
    expect(await setAppointmentDoneAction(ID, "2026-12-01", true)).toEqual({ ok: true, data: undefined });
    expect(await deleteAppointmentAction(ID)).toEqual({ ok: true, data: undefined });
    expect(mocks.revalidatePath).toHaveBeenCalledTimes(3);
  });

  it("show the API's Portuguese message", async () => {
    mocks.apiFetch.mockRejectedValue(new ApiError(400, "Invalid request", "Este compromisso não acontece nessa data.", undefined, { errors: [{ field: "date", message: "Este compromisso não acontece nessa data." }] }));
    expect(await setAppointmentDoneAction(ID, "2026-12-02", true)).toEqual({ ok: false, error: "Este compromisso não acontece nessa data." });
    mocks.apiFetch.mockRejectedValue(new ApiError(404, "Not found", "Compromisso não encontrado."));
    expect(await deleteAppointmentAction(ID)).toEqual({ ok: false, error: "Compromisso não encontrado." });
  });
});
