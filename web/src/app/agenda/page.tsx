import type { Metadata } from "next";
import { monthOf, todayIso } from "@/domain/dates";
import { AgendaView } from "@/features/agenda/AgendaView";
import { buildItems, visibleRange } from "@/features/agenda/calendar";
import { listAppointments } from "@/server/api/agenda";
import { agenda } from "@/server/api/invoices";
import { withApi } from "@/server/api/page";
import { pageUser } from "@/server/session";

export const metadata: Metadata = { title: "Agenda" };

export default withApi(async function AgendaPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await pageUser();
  const sp = await searchParams;
  const today = todayIso();
  const month = typeof sp.mes === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.mes) ? sp.mes : monthOf(today);
  const { from, to } = visibleRange(month);
  // The "Hoje" card is always about today, even when another month is on screen.
  const months = [...new Set([monthOf(from), month, monthOf(to), monthOf(today)])];
  const [money, appointments, todayAppointments] = await Promise.all([
    Promise.all(months.map((m) => agenda(m))),
    listAppointments(from, to),
    today >= from && today <= to ? [] : listAppointments(today, today),
  ]);
  return <AgendaView month={month} items={buildItems(money.flat(), [...appointments, ...todayAppointments])} today={today} />;
});
