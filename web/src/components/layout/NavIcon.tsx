import { CalendarDaysIcon, ChartColumnIcon, ChartNoAxesIcon, ChartPieIcon, LayoutDashboardIcon, ReceiptTextIcon, SettingsIcon, VaultIcon, type IconType } from "@/components/icons";
import type { NavKey } from "@/config/navigation";

const ICONS: Record<NavKey, IconType> = {
  overview: LayoutDashboardIcon,
  transactions: ReceiptTextIcon,
  agenda: CalendarDaysIcon,
  reports: ChartColumnIcon,
  budget: ChartPieIcon,
  reserve: VaultIcon,
  investments: ChartNoAxesIcon,
  settings: SettingsIcon,
};

/** Menu icon: the active item is drawn filled. */
export function NavIcon({ page, active, className }: { page: NavKey; active: boolean; className?: string }) {
  const Glyph = ICONS[page];
  return <Glyph aria-hidden="true" variant={active ? "bold" : "linear"} className={className} />;
}
