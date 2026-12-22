import type { Metadata } from "next";
import { mcpUrl } from "@/config/public-links";
import { OpenFinanceView } from "@/features/settings/open-finance/OpenFinanceView";
import { pageUser } from "@/server/session";

export const metadata: Metadata = { title: "Conectar o Open Finance" };

export default async function OpenFinancePage() {
  await pageUser();
  return <OpenFinanceView mcpUrl={mcpUrl()} />;
}
