"use client";

import Link from "next/link";
import { YelActor } from "@/components/brand/YelActor";
import { Block } from "@/components/common/Card";
import { PlusIcon, SearchIcon } from "@/components/icons";
import { buttonClasses, Button } from "@/components/ui/Button";
import type { Portfolio } from "@/server/api/investments";
import { useInvestmentsArea } from "../InvestmentsShell";
import { concentration, monthlyDividends, openHoldings } from "../portfolio-view";
import { useHiddenValues } from "../useHiddenValues";
import { Concentration } from "./Concentration";
import { DividendsChart } from "./DividendsChart";
import { Highlights } from "./Highlights";
import { Overview } from "./Overview";
import { PortfolioPanel } from "./PortfolioPanel";

/** "Início": what it is all worth and how much it gained, then how it is split or how it got here, then what moved. The rest only when it has something to say. */
export function HomeView({ portfolio }: { portfolio: Portfolio }) {
  const open = openHoldings(portfolio);
  const [hidden] = useHiddenValues();
  const { today } = useInvestmentsArea();
  if (!open.length) return <EmptyHome started={portfolio.holdings.length > 0} />;
  const months = monthlyDividends(portfolio.holdings, today);
  const paid = months.some((m) => m.cents > 0);
  const concentrated = (concentration(open)?.count ?? 0) > 1;
  return (
    <div className="flex flex-col gap-6 sm:gap-8">
      <Overview portfolio={portfolio} hidden={hidden} />
      {/* Side by side, the two have one height: Destaques sets it (with a floor), and the panel fits its content into it. */}
      <div className="grid items-stretch gap-4 sm:gap-5 lg:grid-cols-12">
        <div className="lg:relative lg:col-span-7">
          <PortfolioPanel holdings={open} total={portfolio.value_cents} hidden={hidden} className="lg:absolute lg:inset-0" />
        </div>
        <Highlights holdings={open} hidden={hidden} className="lg:col-span-5 lg:min-h-[30rem]" />
      </div>
      {paid || concentrated ? (
        <div className="grid items-stretch gap-4 sm:gap-5 lg:grid-cols-12">
          {paid ? <DividendsChart months={months} hidden={hidden} className={concentrated ? "lg:col-span-7" : "lg:col-span-12"} /> : null}
          {concentrated ? <Concentration holdings={open} className={paid ? "lg:col-span-5" : "lg:col-span-12"} /> : null}
        </div>
      ) : null}
    </div>
  );
}

function EmptyHome({ started }: { started: boolean }) {
  const { openAdd } = useInvestmentsArea();
  return (
    <Block>
      <div className="flex flex-col items-center py-6 text-center">
        <YelActor scene="box" size={110} />
        <p className="mt-4 text-[17px] font-semibold text-balance text-ink">{started ? "Nenhum investimento em aberto agora" : "Sua carteira está pronta"}</p>
        <p className="mt-1 max-w-md text-[14.5px] leading-relaxed text-balance text-ink-muted">
          {started ? "Os que você encerrou estão na Carteira." : "Registre o que você já tem, ou explore o mercado e acompanhe os seus favoritos antes de investir."}
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <Button variant="primary" icon={PlusIcon} onClick={() => openAdd()}>
            Novo investimento
          </Button>
          <Link href="/investimentos/buscar" className={buttonClasses("secondary", "md")}>
            <SearchIcon aria-hidden="true" className="size-5" />
            Explorar o mercado
          </Link>
        </div>
      </div>
    </Block>
  );
}
