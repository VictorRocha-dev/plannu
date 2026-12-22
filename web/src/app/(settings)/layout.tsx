import type { ReactNode } from "react";
import { SettingsFrame } from "@/features/settings/SettingsFrame";

/** Frame of the pages of Configurações. Their detail pages live outside this group: they have a back link instead. */
export default function SettingsLayout({ children }: { children: ReactNode }) {
  return <SettingsFrame>{children}</SettingsFrame>;
}
