import type { Metadata } from "next";
import { todayIso } from "@/domain/dates";
import { ReserveView } from "@/features/reserve/ReserveView";
import { listAccounts } from "@/server/api/accounts";
import { withApi } from "@/server/api/page";
import { readReserve, reserveHistory, reserveMovements } from "@/server/api/reserve";
import { pageUser } from "@/server/session";

export const metadata: Metadata = { title: "Reserva de emergência" };

export default withApi(async function ReservePage() {
  await pageUser();
  const today = todayIso();
  const [reserve, movements, history, accounts] = await Promise.all([readReserve(), reserveMovements(), reserveHistory(), listAccounts()]);
  return <ReserveView reserve={reserve} movements={movements} history={history} accounts={accounts} today={today} />;
});
