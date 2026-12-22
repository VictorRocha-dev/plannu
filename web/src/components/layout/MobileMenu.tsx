"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { CreditCardIcon, LogOutIcon, UserIcon } from "@/components/icons";
import { isCurrentItem, navigation } from "@/config/navigation";
import { cx } from "@/lib/cx";
import { readTheme, serverTheme, setTheme, subscribeTheme } from "@/lib/theme";
import { signOutAction } from "@/server/auth-actions";
import { Dialog } from "../ui/Dialog";
import { Switch } from "../ui/Switch";
import { NavIcon } from "./NavIcon";
import type { ShellUser } from "./Sidebar";

type MobileMenuProps = { open: boolean; onClose: () => void; pathname: string; user: ShellUser | null };

/** Every page of the app in a bottom sheet, for phones, with the settings across the last row. */
export function MobileMenu({ open, onClose, pathname, user }: MobileMenuProps) {
  const dark = useSyncExternalStore(subscribeTheme, readTheme, serverTheme) === "dark";
  return (
    <Dialog open={open} onClose={onClose} title="Menu">
      <nav aria-label="Todas as telas">
        <ul className="grid grid-cols-2 gap-2">
          {navigation.map((item) => {
            const active = isCurrentItem(pathname, item);
            return (
              // Settings take the whole last row only when it would otherwise be left alone in it.
              <li key={item.key} className={cx("min-w-0", item.group === "settings" && navigation.length % 2 === 1 && "col-span-2")}>
                <Link
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  onClick={onClose}
                  className={cx(
                    "flex h-14 items-center gap-2.5 rounded-2xl px-3 text-[14.5px] max-[350px]:gap-2 max-[350px]:px-2 max-[350px]:text-[13px] transition-colors focus-visible:outline-2 focus-visible:outline-focus",
                    active ? "bg-accent-soft font-semibold text-accent-text" : "bg-surface-muted font-medium text-ink active:bg-line",
                  )}
                >
                  <NavIcon page={item.key} active={active} className={cx("size-6 shrink-0", !active && "text-ink-muted")} />
                  <span className="truncate">{item.label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <div className="mt-4 flex flex-col divide-y divide-line border-t border-line *:min-h-14 *:items-center">
        <div className="flex">
          <Switch className="w-full items-center!" checked={dark} onChange={(on) => setTheme(on ? "dark" : "light")} label="Modo escuro" />
        </div>
        <Link href="/conta" onClick={onClose} className="flex min-h-14 w-full items-center gap-3 text-left text-[15px] font-medium text-ink">
          <UserIcon aria-hidden="true" className="size-6 text-ink-muted" />
          Minha conta
        </Link>
        <Link href="/assinatura" onClick={onClose} className="flex min-h-14 w-full items-center gap-3 text-left text-[15px] font-medium text-ink">
          <CreditCardIcon aria-hidden="true" className="size-6 text-ink-muted" />
          Assinatura
        </Link>
        {user ? (
          <form action={signOutAction} className="flex">
            <button type="submit" className="flex min-h-14 w-full items-center gap-3 text-left text-[15px] font-medium text-ink">
              <LogOutIcon aria-hidden="true" className="size-6 text-ink-muted" />
              Sair
            </button>
          </form>
        ) : null}
      </div>
    </Dialog>
  );
}
