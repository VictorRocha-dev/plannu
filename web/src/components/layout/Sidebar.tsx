"use client";

import { PlanInactiveCard } from "@/features/billing/PlanInactiveCard";
import { LogOutIcon, PanelLeftCloseIcon, PanelLeftOpenIcon, ShieldCheckIcon } from "@/components/icons";
import Link from "next/link";
import type { ReactElement } from "react";
import { PRODUCT_HOME } from "@/config/app-base";
import { adminLink, isActive, isCurrentItem, navigationGroups, type NavItem } from "@/config/navigation";
import { cx } from "@/lib/cx";
import { signOutAction } from "@/server/auth-actions";
import { Logo, LogoSymbol } from "../brand/Logo";
import { IconButton } from "../ui/IconButton";
import { Tooltip } from "../ui/Tooltip";
import { NavIcon } from "./NavIcon";

export type ShellUser = { name: string; email: string; image: string | null };

/** What the shell shows depending on who is signed in: "Administração" for the owner. */
export type ShellFeatures = { admin: boolean; /** An account that never paid: no menu, only its subscription page. */ focused: boolean; /** The live demo: the example account, without the pages of a real one (plan, account). */ demo?: boolean; /** The plan is not active: everything is readable, nothing can be changed. */ inactive?: boolean };

const itemClasses = (collapsed: boolean, active = false) =>
  cx(
    "relative flex h-11 w-full items-center rounded-xl text-left text-[14.5px] font-medium transition-colors duration-150",
    "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus",
    collapsed ? "justify-center" : "gap-3 px-3.5",
    active ? "bg-nav-active text-nav-active-text before:absolute font-semibold before:inset-y-3 before:left-0 before:w-[3px] before:rounded-full before:bg-highlight" : "text-nav-muted hover:bg-nav-hover hover:text-nav-text",
  );

function WithTooltip({ collapsed, content, children }: { collapsed: boolean; content: string; children: ReactElement }) {
  return (
    <Tooltip content={content} placement="right" disabled={!collapsed}>
      {children}
    </Tooltip>
  );
}

function NavLink({ item, pathname, collapsed }: { item: NavItem; pathname: string; collapsed: boolean }) {
  const active = isCurrentItem(pathname, item);
  return (
    <WithTooltip collapsed={collapsed} content={item.label}>
      <Link href={item.href} aria-current={active ? "page" : undefined} aria-label={collapsed ? item.label : undefined} className={itemClasses(collapsed, active)}>
        <NavIcon page={item.key} active={active} className="size-[22px] shrink-0" />
        {collapsed ? null : <span className="min-w-0 flex-1 truncate">{item.label}</span>}
      </Link>
    </WithTooltip>
  );
}

type SidebarProps = { pathname: string; collapsed: boolean; onToggleCollapsed?: () => void; user: ShellUser | null; features: ShellFeatures };

/** Shown when the login is off (AUTH_DISABLED, local use). */
const LOCAL_USER: ShellUser = { name: "Uso local", email: "Login desativado", image: null };

/** Side menu fixed to the left edge: brand row, what the app does and its settings, then the signed-in user and "Sair". */
export function Sidebar({ pathname, collapsed, onToggleCollapsed, user, features }: SidebarProps) {
  const person = user ?? LOCAL_USER;
  const toggle = onToggleCollapsed ? (
    <IconButton tone="onNav" label={collapsed ? "Expandir menu" : "Recolher menu"} aria-expanded={!collapsed} icon={collapsed ? PanelLeftOpenIcon : PanelLeftCloseIcon} onClick={onToggleCollapsed} />
  ) : null;
  const identity = (
    <>
      {person.image ? (
        // eslint-disable-next-line @next/next/no-img-element -- Google profile photo
        <img src={person.image} alt="" referrerPolicy="no-referrer" className="size-10 shrink-0 rounded-full object-cover" />
      ) : (
        <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full bg-accent font-semibold text-on-accent">
          {person.name.slice(0, 1).toUpperCase()}
        </span>
      )}
      {collapsed ? null : (
        <span className="min-w-0">
          <span className="block truncate text-[14px] font-semibold">{person.name}</span>
          <span className="block truncate text-[12.5px] text-nav-muted">{features.demo ? "Dados de exemplo" : person.email}</span>
        </span>
      )}
    </>
  );
  return (
    <aside
      className={cx(
        "hidden h-full shrink-0 flex-col border-r border-nav-border bg-nav text-nav-text transition-[width] duration-200 ease-out sm:flex",
        collapsed ? "w-[76px]" : "w-[256px]",
      )}
    >
      <div className={cx("flex shrink-0 items-center", collapsed ? "flex-col gap-3 pt-5 pb-2" : "h-[92px] gap-1 pr-2.5 pl-5")}>
        <Link href="/" aria-label="Visão geral" className={cx("flex min-w-0 items-center gap-2 text-nav-text", !collapsed && "flex-1")}>
          {collapsed ? <LogoSymbol height={46} /> : <Logo height={50} />}
        </Link>
        {toggle}
      </div>

      <nav aria-label="Menu principal" className="yv-scroll min-h-0 flex-1 overflow-y-auto px-3 py-2">
        {navigationGroups.map(({ group, items }) => (
          <ul key={group} className={cx("flex flex-col gap-1", group === "settings" && "mt-3 border-t border-nav-border pt-3")}>
            {items.map((item) => (
              <li key={item.key}>
                <NavLink item={item} pathname={pathname} collapsed={collapsed} />
              </li>
            ))}
          </ul>
        ))}
      </nav>

      <div className={cx("shrink-0 border-t border-nav-border p-3", collapsed && "flex flex-col items-center px-2")}>
        {features.inactive ? <PlanInactiveCard collapsed={collapsed} /> : null}
        {features.demo ? (
          <div className={cx("flex items-center py-1.5", !collapsed && "gap-3 px-2")}>{identity}</div>
        ) : (
          <WithTooltip collapsed={collapsed} content="Minha conta">
            <Link
              href="/conta"
              aria-label={collapsed ? "Minha conta" : undefined}
              aria-current={pathname === "/conta" ? "page" : undefined}
              className={cx("flex items-center rounded-xl py-1.5 transition-colors hover:bg-nav-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus", !collapsed && "gap-3 px-2")}
            >
              {identity}
            </Link>
          </WithTooltip>
        )}
        {features.admin ? (
          <WithTooltip collapsed={collapsed} content={adminLink.label}>
            <Link href={adminLink.href} aria-label={collapsed ? adminLink.label : undefined} aria-current={isActive(pathname, adminLink.href) ? "page" : undefined} className={cx(itemClasses(collapsed, isActive(pathname, adminLink.href)), "mt-1.5")}>
              <ShieldCheckIcon aria-hidden="true" className="size-[22px]" />
              {collapsed ? null : adminLink.label}
            </Link>
          </WithTooltip>
        ) : null}

        {features.demo ? (
          <WithTooltip collapsed={collapsed} content="Sair da demonstração">
            <a href={PRODUCT_HOME} aria-label={collapsed ? "Sair da demonstração" : undefined} className={cx(itemClasses(collapsed), "mt-1")}>
              <LogOutIcon aria-hidden="true" className="size-[22px]" />
              {collapsed ? null : "Sair da demonstração"}
            </a>
          </WithTooltip>
        ) : user ? (
          <form action={signOutAction} className="mt-1 w-full">
            <WithTooltip collapsed={collapsed} content="Sair">
              <button type="submit" aria-label={collapsed ? "Sair" : undefined} className={itemClasses(collapsed)}>
                <LogOutIcon aria-hidden="true" className="size-[22px]" />
                {collapsed ? null : "Sair"}
              </button>
            </WithTooltip>
          </form>
        ) : null}
      </div>
    </aside>
  );
}
