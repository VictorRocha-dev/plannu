"use client";

import { MoonIcon, SunIcon } from "@/components/icons";
import { useSyncExternalStore } from "react";
import { cx } from "@/lib/cx";
import { readTheme, serverTheme, setTheme, subscribeTheme } from "@/lib/theme";
import { Tooltip } from "../ui/Tooltip";

/** Square icon button that switches light and dark. `onNav` for the phone top bar. */
export function ThemeToggle({ tone = "default", className }: { tone?: "default" | "onNav"; className?: string }) {
  const theme = useSyncExternalStore(subscribeTheme, readTheme, serverTheme);
  const dark = theme === "dark";
  const label = dark ? "Usar tema claro" : "Usar tema escuro";
  const Icon = dark ? SunIcon : MoonIcon;
  return (
    <Tooltip content={label} placement="bottom">
      <button
        type="button"
        onClick={() => setTheme(dark ? "light" : "dark")}
        aria-label={label}
        className={cx(
          "grid size-9 shrink-0 max-sm:size-10 place-items-center rounded-lg transition-colors outline-none focus-visible:ring-4 focus-visible:ring-focus/25 2xl:size-10",
          tone === "onNav" ? "text-nav-muted hover:bg-nav-hover hover:text-nav-text" : "text-ink-muted hover:bg-surface-muted hover:text-ink",
          className,
        )}
      >
        <Icon aria-hidden="true" className="size-[22px]" />
      </button>
    </Tooltip>
  );
}
