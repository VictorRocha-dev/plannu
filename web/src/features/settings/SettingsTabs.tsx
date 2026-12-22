"use client";

import { usePathname } from "next/navigation";
import { TabNav } from "@/components/common/TabNav";
import { isActive, settingsTabsFor } from "@/config/navigation";

/** The tabs of Configurações; "Assinatura" is one of them only where the server charges. */
export function SettingsTabs({ billing, demo = false }: { billing: boolean; demo?: boolean }) {
  const pathname = usePathname();
  return <TabNav label="Seções das configurações" tabs={settingsTabsFor(billing, demo).map((tab) => ({ ...tab, active: isActive(pathname, tab.href) }))} className="px-5 max-sm:gap-3.5 sm:px-7" />;
}
