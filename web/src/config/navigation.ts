export type NavKey = "overview" | "transactions" | "agenda" | "reports" | "budget" | "reserve" | "investments" | "settings";

/** What the app does, and its settings. */
type NavGroup = "main" | "settings";

export type NavItem = { key: NavKey; href: string; label: string; short: string; group: NavGroup };

/** Pages of Configurações, in the order of its tabs. The menu opens the first. */
export const settingsTabs = [
  { href: "/contas", label: "Contas" },
  { href: "/cartoes", label: "Cartões" },
  { href: "/categorias", label: "Categorias" },
  { href: "/tags", label: "Tags" },
  { href: "/open-finance", label: "Open Finance" },
  { href: "/configuracoes", label: "Gerais" },
];

/** The plan, a tab of Configurações only where the server charges (hidden when self-hosted). */
export const subscriptionTab = { href: "/assinatura", label: "Assinatura" };

/** The tabs to show: with "Assinatura" (before the general ones) where the server charges. The demo has neither it nor "Open Finance" (nothing to connect, nothing to pay). */
export const settingsTabsFor = (billing: boolean, demo = false) => {
  if (demo) return settingsTabs.filter((tab) => tab.href !== "/open-finance");
  return billing ? [...settingsTabs.slice(0, -1), subscriptionTab, settingsTabs[settingsTabs.length - 1]] : settingsTabs;
};

/** The owner's panel: outside the app's own pages, shown only to who carries the admin role. */
export const adminLink = { href: "/admin", label: "Administração" };

/** In the order of the sidebar and of the phone menu. */
export const navigation: NavItem[] = [
  { key: "overview", href: "/", label: "Visão geral", short: "Início", group: "main" },
  { key: "transactions", href: "/lancamentos", label: "Lançamentos", short: "Lançamentos", group: "main" },
  { key: "agenda", href: "/agenda", label: "Agenda", short: "Agenda", group: "main" },
  { key: "reports", href: "/relatorios", label: "Relatórios", short: "Relatórios", group: "main" },
  { key: "budget", href: "/orcamento", label: "Orçamento", short: "Orçamento", group: "main" },
  { key: "reserve", href: "/reserva", label: "Reserva", short: "Reserva", group: "main" },
  { key: "investments", href: "/investimentos", label: "Investimentos", short: "Investimentos", group: "main" },
  { key: "settings", href: settingsTabs[0].href, label: "Configurações", short: "Config.", group: "settings" },
];

const GROUPS: NavGroup[] = ["main", "settings"];
export const navigationGroups = GROUPS.map((group) => ({ group, items: navigation.filter((item) => item.group === group) }));

/** Phone bottom bar; the other pages are in its "Menu". */
const MOBILE_ORDER: NavKey[] = ["overview", "transactions", "reserve", "reports"];
export const mobileNavigation = MOBILE_ORDER.map((key) => navigation.find((item) => item.key === key)!);

export const isActive = (pathname: string, href: string) => (href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`));

/** Configurações covers every one of its tabs, not only the one it opens. */
export const isCurrentItem = (pathname: string, item: NavItem) => (item.key === "settings" ? [...settingsTabs, subscriptionTab].some((tab) => isActive(pathname, tab.href)) : isActive(pathname, item.href));
