"use client";

import { usePathname } from "next/navigation";
import { TabNav } from "@/components/common/TabNav";
import { isActive, settingsTabs } from "@/config/navigation";

export function SettingsTabs() {
  const pathname = usePathname();
  return <TabNav label="Seções das configurações" tabs={settingsTabs.map((tab) => ({ ...tab, active: isActive(pathname, tab.href) }))} className="px-5 max-sm:gap-3.5 sm:px-7" />;
}
