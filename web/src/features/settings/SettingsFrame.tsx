import type { ReactNode } from "react";
import { pageClasses, pageTitleClasses } from "@/components/layout/Page";
import { readBilling, showsPlan } from "@/server/api/billing";
import { isDemoSession } from "@/server/demo-session";
import { SettingsTabs } from "./SettingsTabs";

/** The frame of Configurações: its title, its tabs and the page of the tab. "Assinatura" is a tab only where the server charges. */
export async function SettingsFrame({ children }: { children: ReactNode }) {
  // The API being unreachable must not hide the tab: the page itself says what went wrong.
  const [billing, demo] = await Promise.all([readBilling().then(showsPlan, () => true), isDemoSession()]);
  return (
    <div className={pageClasses}>
      <header className="min-w-0 overflow-hidden rounded-3xl border border-line bg-surface">
        <h1 className={`${pageTitleClasses} px-5 pt-5 sm:px-7 sm:pt-6`}>Configurações</h1>
        <SettingsTabs billing={billing} demo={demo} />
      </header>
      <div className="mt-5">{children}</div>
    </div>
  );
}
