"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Block } from "@/components/common/Card";
import { StarIcon } from "@/components/icons";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import type { MarketAsset, QuotedClass } from "@/server/api/market-types";
import { assetPath, CLASS_INFO, CLASS_SLUGS, QUOTED_CLASSES } from "../classes";
import { useInvestmentsArea } from "../InvestmentsShell";
import { MarketList } from "../MarketList";

/** "Buscar": the whole market of each kind, ready to scroll, to look at any paper or coin before investing. */
export function SearchView({ initialClass, favorites }: { initialClass: QuotedClass; /** "class:symbol" of each favorite. */ favorites: string[] }) {
  const { portfolio } = useInvestmentsArea();
  const router = useRouter();
  const [assetClass, setAssetClass] = useState(initialClass);
  const held = new Set(portfolio.holdings.filter((h) => !h.closed && h.symbol).map((h) => `${h.class}:${h.symbol}`));
  const starred = new Set(favorites);

  const pick = (next: QuotedClass) => {
    setAssetClass(next);
    // In the address, so "Voltar" from an asset page comes back to the same list.
    router.replace(`/investimentos/buscar?tipo=${CLASS_SLUGS[next]}`, { scroll: false });
  };

  const tag = (asset: MarketAsset) => {
    const key = `${asset.class}:${asset.symbol}`;
    return (
      <>
        {held.has(key) ? <span className="rounded-full bg-accent-soft px-2 py-px text-[12px] leading-5 font-semibold text-accent-text">Na carteira</span> : null}
        {starred.has(key) ? (
          <>
            <StarIcon variant="bold" aria-hidden="true" className="size-4 text-highlight" />
            <span className="sr-only">Favorito</span>
          </>
        ) : null}
      </>
    );
  };

  return (
    <Block>
      <div className="flex flex-col gap-4">
        <div>
          <h2 className="text-[17px] font-semibold tracking-tight text-ink">Explore o mercado</h2>
          <p className="mt-0.5 text-[14px] text-ink-muted">Veja o preço e o gráfico de qualquer investimento antes de decidir. Só informação, nada é comprado aqui.</p>
        </div>
        <SegmentedControl
          label="Tipo de investimento"
          value={assetClass}
          onChange={pick}
          className="max-sm:w-full"
          options={QUOTED_CLASSES.map((c) => ({ value: c, label: CLASS_INFO[c].short }))}
        />
        <MarketList key={assetClass} assetClass={assetClass} href={(asset) => assetPath(asset.class, asset.symbol)} tag={tag} />
      </div>
    </Block>
  );
}
