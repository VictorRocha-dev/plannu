"use client";

import { Menu } from "@ark-ui/react/menu";
import { Portal } from "@ark-ui/react/portal";
import type { IconType } from "@/components/icons";
import type { ReactElement, ReactNode } from "react";
import { cx } from "@/lib/cx";

export type MenuAction = { label: string; icon: IconType; onSelect: () => void; iconClassName?: string; trailing?: ReactNode; danger?: boolean };

/** Round outlined icon button of the toolbars (view mode, "more options"). */
export const roundButtonClasses =
  "grid size-10 shrink-0 place-items-center rounded-full border border-line text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink data-[state=open]:bg-surface-muted ";

/** Dropdown of actions on any button, with arrow keys, type-ahead and Escape (Ark UI menu). */
export function ActionMenu({ trigger, actions, placement = "bottom-end" }: { trigger: ReactElement; actions: MenuAction[]; placement?: "bottom-end" | "bottom-start" }) {
  return (
    <Menu.Root positioning={{ placement, gutter: 6 }} lazyMount unmountOnExit>
      <Menu.Trigger asChild>{trigger}</Menu.Trigger>
      <Portal>
        <Menu.Positioner>
          <Menu.Content className="min-w-44 rounded-2xl border border-line bg-surface-raised p-1.5 text-ink shadow-popover outline-none">
            {actions.map(({ label, icon: ActionIcon, onSelect, iconClassName, trailing, danger }) => (
              <Menu.Item
                key={label}
                value={label}
                onSelect={onSelect}
                className={cx("flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-[14px] font-medium outline-none data-[highlighted]:bg-surface-muted", danger && "text-danger")}
              >
                <ActionIcon aria-hidden="true" className={cx("size-5 shrink-0", iconClassName ?? (danger ? "text-danger" : "text-ink-muted"))} />
                <span className="flex-1">{label}</span>
                {trailing}
              </Menu.Item>
            ))}
          </Menu.Content>
        </Menu.Positioner>
      </Portal>
    </Menu.Root>
  );
}
