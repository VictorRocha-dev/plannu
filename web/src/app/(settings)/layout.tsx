import type { ReactNode } from "react";
import { pageClasses, pageTitleClasses } from "@/components/layout/Page";
import { SettingsTabs } from "@/features/settings/SettingsTabs";

/** Frame of the five pages of Configurações. Their detail pages live outside this group: they have a back link instead. */
export default function SettingsLayout({ children }: { children: ReactNode }) {
  return (
    <div className={pageClasses}>
      <header className="min-w-0 overflow-hidden rounded-3xl border border-line bg-surface">
        <h1 className={`${pageTitleClasses} px-5 pt-5 sm:px-7 sm:pt-6`}>Configurações</h1>
        <SettingsTabs />
      </header>
      <div className="mt-5">{children}</div>
    </div>
  );
}
