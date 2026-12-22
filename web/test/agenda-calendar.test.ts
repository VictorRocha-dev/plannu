import { describe, expect, it } from "vitest";
import { buildItems, groupByDay, longDayLabel, monthWeeks, shortValue, statusText, summarize } from "@/features/agenda/calendar";
import type { AppointmentOccurrence } from "@/server/api/agenda";
import type { AgendaItem } from "@/server/api/invoices";

const today = "2026-12-12";
const money = (patch: Partial<AgendaItem>): AgendaItem => ({ id: "t1", kind: "transaction", description: "Conta", date: "2026-12-15", amount_cents: -3500, paid: false, category_id: null, card_id: null, transaction: null, owed_cents: 0, ...patch });
const appointment = (patch: Partial<AppointmentOccurrence>): AppointmentOccurrence => ({ id: "1", title: "Dentista", location: null, date: today, time: "14:00", repeat: "none", occurrence_date: today, done: false, ...patch });

describe("monthWeeks", () => {
  it("covers the month with the neighbour days", () => {
    const december = monthWeeks("2026-12");
    expect(december).toHaveLength(5);
    expect([december[0][0], december[4][6]]).toEqual(["2026-11-29", "2027-01-02"]);
  });
  it("uses four or six weeks when the month needs them", () => {
    expect(monthWeeks("2026-02")).toHaveLength(4);
    expect(monthWeeks("2026-08")).toHaveLength(6);
  });
});

describe("summarize", () => {
  it("counts only what is pending in the month", () => {
    const items = buildItems(
      [
        money({ id: "t1" }),
        money({ id: "t2", date: "2026-12-20", amount_cents: -20000 }),
        money({ id: "t3", date: "2027-01-01", amount_cents: -13016 }),
        money({ id: "t4", date: "2026-12-07", amount_cents: 400000, paid: true }),
        money({ id: "i1", kind: "invoice", date: "2026-12-10", amount_cents: -50000, owed_cents: 0, paid: true }),
      ],
      [],
    );
    const s = summarize(items, "2026-12", today);
    expect(s.toPay).toEqual({ cents: 23500, count: 2 });
    expect(s.toReceive).toEqual({ cents: 0, count: 0 });
    expect(s.counts).toEqual({ appointments: 0, bills: 2, income: 0, done: 0 });
    expect(s.today).toEqual({ appointments: [], bills: 0 });
  });
  it("uses what is still owed on a partially paid bill", () => {
    const items = buildItems([money({ id: "i1", kind: "invoice", amount_cents: -50000, owed_cents: 20000 })], []);
    expect(summarize(items, "2026-12", today).toPay).toEqual({ cents: 20000, count: 1 });
  });
  it("keeps today's figures while another month is on screen", () => {
    const s = summarize(buildItems([money({ date: today })], [appointment({}), appointment({ id: "2", done: true })]), "2027-03", today);
    expect(s.today.appointments).toHaveLength(1);
    expect(s.today.bills).toBe(1);
    expect(s.counts.appointments).toBe(0);
  });
});

describe("texts", () => {
  const status = (date: string, patch: Partial<AgendaItem> = {}) => statusText(buildItems([money({ date, ...patch })], [])[0], today);
  it("says when a bill is due", () => {
    expect(status("2026-12-15")).toBe("Vence em 3 dias");
    expect(status("2026-12-13")).toBe("Vence amanhã");
    expect(status(today)).toBe("Vence hoje");
    expect(status("2026-12-11")).toBe("Venceu ontem");
    expect(status("2026-12-10")).toBe("Venceu há 2 dias");
    expect(status("2026-12-15", { amount_cents: 100 })).toBe("Recebimento previsto em 3 dias");
  });
  it("shortens whole values and names days", () => {
    expect(shortValue(3500)).toBe("R$ 35");
    expect(shortValue(13016)).toBe("R$ 130,16");
    expect(longDayLabel("2026-12-15")).toBe("Terça, 15 de dezembro");
  });
  it("puts appointments before bills in a day, done ones last, and leaves paid bills out", () => {
    const day = groupByDay(buildItems([money({ id: "paid", date: today, paid: true }), money({ id: "open", date: today })], [appointment({ id: "1", done: true }), appointment({ id: "2" })])).get(today)!;
    expect(day.map((i) => i.key)).toEqual([`a2-${today}`, "open", `a1-${today}`]);
  });
});
