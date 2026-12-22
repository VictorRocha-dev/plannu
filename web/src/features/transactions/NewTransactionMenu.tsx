"use client";

import { ArrowLeftRightIcon, ArrowUpRightIcon, PlusIcon, ArrowDownLeftIcon } from "@/components/icons";
import { useComposer } from "@/components/finance/Composer";
import { buttonClasses } from "@/components/ui/Button";
import { ActionMenu, type MenuAction } from "./ActionMenu";

const letter = (key: string) => <kbd className="max-sm:hidden rounded-md border border-line px-1.5 font-sans text-[12.5px] font-medium text-ink-muted">{key}</kbd>;

/** "+ Lançamento": picks what to create. On a card bill (`cardId`) it starts on that card and has no transfers. */
export function NewTransactionMenu({ cardId }: { cardId?: number }) {
  const { create } = useComposer();
  const actions: MenuAction[] = [
    { label: "Nova despesa", icon: ArrowUpRightIcon, iconClassName: "text-danger", trailing: letter("D"), onSelect: () => create("expense", { cardId }) },
    { label: "Nova receita", icon: ArrowDownLeftIcon, iconClassName: "text-success", trailing: letter("R"), onSelect: () => create("income", { cardId }) },
  ];
  if (!cardId) actions.push({ label: "Nova transferência", icon: ArrowLeftRightIcon, trailing: letter("T"), onSelect: () => create("transfer") });
  return (
    <ActionMenu
      placement="bottom-start"
      actions={actions}
      trigger={
        <button type="button" className={buttonClasses("primary")}>
          <PlusIcon aria-hidden="true" className="size-5" />
          Lançamento
        </button>
      }
    />
  );
}
