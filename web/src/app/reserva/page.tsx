import type { Metadata } from "next";
import { todayIso } from "@/domain/dates";
import { ReserveView } from "@/features/reserve/ReserveView";
import { getQ } from "@/server/db";
import { listAccounts } from "@/server/repo";
import { readReserve, reserveHistory, reserveMovements } from "@/server/reserve";
import { pageUser } from "@/server/session";

export const metadata: Metadata = { title: "Reserva de emergência" };

export default async function ReservePage() {
  await pageUser();
  const q = await getQ();
  const today = todayIso();
  const [reserve, movements, history, accounts] = await Promise.all([readReserve(q, today), reserveMovements(q), reserveHistory(q, today), listAccounts()]);
  return <ReserveView reserve={reserve} movements={movements} history={history} accounts={accounts} today={today} />;
}
