"use client";

import { usePathname, useRouter } from "next/navigation";
import { createContext, use, useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { TabNav } from "@/components/common/TabNav";
import { EllipsisVerticalIcon, EyeIcon, EyeOffIcon, FileDownIcon, PlusIcon, RefreshIcon } from "@/components/icons";
import { pageClasses, pageTitleClasses } from "@/components/layout/Page";
import { Button, buttonClasses } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import type { IsoDate } from "@/domain/dates";
import type { Account } from "@/domain/types";
import { cx } from "@/lib/cx";
import { ActionMenu } from "@/features/transactions/ActionMenu";
import type { Portfolio } from "@/server/api/investments";
import { AddInvestmentDialog, type AddPrefill } from "./AddInvestmentDialog";
import { B3ImportDialog } from "./import/B3ImportDialog";
import { InvestmentsOnboarding } from "./onboarding/InvestmentsOnboarding";
import { useHiddenValues } from "./useHiddenValues";

type Area = {
  portfolio: Portfolio;
  /** Active accounts. */
  accounts: Account[];
  today: IsoDate;
  /** "Novo investimento", empty or with the kind and the asset already chosen. */
  openAdd: (prefill?: AddPrefill) => void;
  /** "Importar da B3". */
  openImport: () => void;
};

const AreaContext = createContext<Area | null>(null);

/** What every page of Investimentos shares. Only inside the area, after the first steps. */
export function useInvestmentsArea(): Area {
  const area = use(AreaContext);
  if (!area) throw new Error("useInvestmentsArea outside Investimentos");
  return area;
}

const TABS = [
  { href: "/investimentos", label: "Início" },
  { href: "/investimentos/carteira", label: "Carteira" },
  { href: "/investimentos/buscar", label: "Buscar" },
  { href: "/investimentos/favoritos", label: "Favoritos" },
];

/** An asset page belongs to "Buscar", where it is found. */
const isTab = (pathname: string, href: string) =>
  href === "/investimentos" ? pathname === href : pathname.startsWith(href) || (href === "/investimentos/buscar" && pathname.startsWith("/investimentos/ativo/"));

type Props = { portfolio: Portfolio | null; accounts: Account[]; reserveIds: string[]; today: IsoDate; children: ReactNode };

/** The frame of Investimentos: the first steps on the first visit; after them, the title, the eye, the tabs and "Novo investimento". */
export function InvestmentsShell({ portfolio, accounts, reserveIds, today, children }: Props) {
  // Kept apart from `portfolio`: the steps show their own ending after the portfolio exists.
  const [onboarding, setOnboarding] = useState(portfolio === null);
  const [returning, setReturning] = useState(false);
  const exists = portfolio !== null;
  const [existed, setExisted] = useState(exists);
  if (exists !== existed) {
    setExisted(exists);
    // Everything was deleted: start over.
    if (!exists) setOnboarding(true);
  }
  const [adding, setAdding] = useState<{ prefill: AddPrefill | null; run: number } | null>(null);
  const [importing, setImporting] = useState(false);
  const [hidden, setHidden] = useHiddenValues();
  const [refreshing, startRefresh] = useTransition();
  const router = useRouter();
  const pathname = usePathname();
  const title = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (returning) title.current?.focus();
  }, [returning]);

  if (onboarding || !portfolio) {
    return (
      <InvestmentsOnboarding
        accounts={accounts}
        reserveIds={reserveIds}
        today={today}
        investmentIds={[]}
        onClose={(next) => {
          setOnboarding(false);
          setReturning(true);
          if (next) router.push(next);
        }}
        onImport={() => {
          setOnboarding(false);
          setImporting(true);
        }}
      />
    );
  }

  const area: Area = {
    portfolio,
    accounts,
    today,
    openAdd: (prefill) => setAdding((a) => ({ prefill: prefill ?? null, run: (a?.run ?? 0) + 1 })),
    openImport: () => setImporting(true),
  };

  return (
    <AreaContext value={area}>
      <div className={pageClasses}>
        <header className="min-w-0 overflow-hidden rounded-3xl border border-line bg-surface">
          <div className="flex items-center justify-between gap-3 px-5 pt-4 sm:px-7 sm:pt-5">
            <h1 ref={title} tabIndex={-1} className={cx(pageTitleClasses, "min-w-0 outline-none")}>
              Investimentos
            </h1>
            <div className="-mr-1.5 flex items-center gap-1">
              <IconButton label={hidden ? "Mostrar valores" : "Esconder valores"} icon={hidden ? EyeOffIcon : EyeIcon} aria-pressed={hidden} onClick={() => setHidden(!hidden)} />
              <IconButton
                label={refreshing ? "Atualizando os preços…" : "Atualizar os preços"}
                icon={RefreshIcon}
                aria-busy={refreshing || undefined}
                disabled={refreshing}
                className={cx(refreshing && "[&_svg]:animate-spin")}
                onClick={() => startRefresh(() => router.refresh())}
              />
              <ActionMenu
                actions={[
                  { label: "Importar da B3", icon: FileDownIcon, onSelect: () => setImporting(true) },
                ]}
                trigger={
                  <button type="button" aria-label="Mais opções" className={buttonClasses("ghost", "md", "w-10 shrink-0 px-0")}>
                    <EllipsisVerticalIcon aria-hidden="true" className="size-5 shrink-0" />
                  </button>
                }
              />
              <Button variant="primary" icon={PlusIcon} className="ml-2 max-sm:hidden" onClick={() => area.openAdd()}>
                Novo investimento
              </Button>
              <IconButton label="Novo investimento" icon={PlusIcon} className="bg-accent text-on-accent! hover:bg-accent-hover! sm:hidden" onClick={() => area.openAdd()} />
            </div>
          </div>
          <TabNav label="Seções de investimentos" tabs={TABS.map((tab) => ({ ...tab, active: isTab(pathname, tab.href) }))} className="mt-1 px-5 max-sm:gap-4 sm:px-7" />
        </header>
        <div className="mt-5">{children}</div>
      </div>
      {adding ? <AddInvestmentDialog key={adding.run} prefill={adding.prefill} portfolio={portfolio} accounts={accounts} today={today} onClose={() => setAdding(null)} /> : null}
      {importing ? <B3ImportDialog portfolio={portfolio} onClose={() => setImporting(false)} /> : null}
    </AreaContext>
  );
}
