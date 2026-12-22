"use client";

import Link from "next/link";
import { useState } from "react";
import { MenuIcon } from "@/components/icons";
import { isCurrentItem, mobileNavigation } from "@/config/navigation";
import { cx } from "@/lib/cx";
import { Logo } from "../brand/Logo";
import { MobileMenu } from "./MobileMenu";
import { NavIcon } from "./NavIcon";
import type { ShellFeatures, ShellUser } from "./Sidebar";
import { ThemeToggle } from "./ThemeToggle";

/** Phone top bar (brand and the theme switch). */
export function MobileTopBar() {
  return (
    <header className="z-30 shrink-0 border-b border-nav-border bg-nav pt-[env(safe-area-inset-top,0px)] text-nav-text sm:hidden">
      <div className="flex h-16 items-center gap-2.5 px-4">
        <Link href="/" aria-label="Visão geral" className="rounded-lg">
          <Logo height={44} />
        </Link>
        <ThemeToggle tone="onNav" className="-mr-2 ml-auto" />
      </div>
    </header>
  );
}

const slotClasses = (active: boolean) =>
  cx(
    "relative flex h-[60px] w-full min-w-0 flex-col items-center justify-center gap-1 px-0.5 text-[11px] leading-none max-[350px]:text-[10px] transition-colors",
    "before:absolute before:top-0 before:h-[3px] before:w-8 before:rounded-b-full before:transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus",
    active ? "font-semibold text-accent-text before:bg-highlight" : "font-medium text-ink-muted",
  );

/** Phone bottom bar: the main pages and "Menu", which opens all of them. */
export function MobileBottomNav({ pathname, user, features }: { pathname: string; user: ShellUser | null; features: ShellFeatures }) {
  const [menu, setMenu] = useState(false);
  // On a page that is not in the bar, "Menu" is where it came from.
  const elsewhere = !mobileNavigation.some((item) => isCurrentItem(pathname, item));
  return (
    <>
      <nav aria-label="Menu principal" className="z-30 shrink-0 border-t border-line bg-surface pb-[env(safe-area-inset-bottom,0px)] sm:hidden">
        <ul className="grid grid-cols-5">
          {mobileNavigation.map((item) => {
            const active = isCurrentItem(pathname, item);
            return (
              <li key={item.key} className="min-w-0">
                <Link href={item.href} aria-label={item.short !== item.label ? item.label : undefined} aria-current={active ? "page" : undefined} className={slotClasses(active)}>
                  <NavIcon page={item.key} active={active} className="size-6 shrink-0" />
                  <span className="max-w-full truncate py-px">{item.short}</span>
                </Link>
              </li>
            );
          })}
          <li className="min-w-0">
            <button type="button" aria-haspopup="dialog" aria-expanded={menu} onClick={() => setMenu(true)} className={slotClasses(elsewhere)}>
              <MenuIcon aria-hidden="true" variant={elsewhere ? "bold" : "linear"} className="size-6 shrink-0" />
              <span className="py-px">Menu</span>
            </button>
          </li>
        </ul>
      </nav>
      <MobileMenu open={menu} onClose={() => setMenu(false)} pathname={pathname} user={user} features={features} />
    </>
  );
}
