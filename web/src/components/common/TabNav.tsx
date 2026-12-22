"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { cx } from "@/lib/cx";

export type TabLink = { href: string; label: string; active: boolean };

/** Row of links that looks like tabs. It scrolls sideways when it does not fit, keeping the current one in view. */
export function TabNav({ label, tabs, className }: { label: string; tabs: TabLink[]; className?: string }) {
  const list = useRef<HTMLUListElement>(null);
  const current = tabs.find((tab) => tab.active)?.href;

  useEffect(() => {
    const row = list.current;
    const link = row?.querySelector("[aria-current]");
    if (!row || !link) return;
    const box = row.getBoundingClientRect();
    const tab = link.getBoundingClientRect();
    if (tab.left < box.left || tab.right > box.right) row.scrollLeft += tab.left + tab.width / 2 - (box.left + box.width / 2);
  }, [current]);

  return (
    <nav aria-label={label}>
      <ul ref={list} className={cx("flex gap-5 overflow-x-auto overflow-y-hidden [scrollbar-width:none] sm:gap-9", className)}>
        {tabs.map(({ href, label: text, active }) => (
          <li key={text} className="shrink-0">
            <Link
              href={href}
              scroll={false}
              aria-current={active ? "page" : undefined}
              className={cx(
                "-mb-px flex h-14 items-center border-b-2 text-[14px] font-medium whitespace-nowrap transition-colors focus-visible:outline-offset-[-2px] sm:text-[15px]",
                active ? "border-accent text-ink" : "border-transparent text-ink-muted hover:text-ink",
              )}
            >
              {text}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
