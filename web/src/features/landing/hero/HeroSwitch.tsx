"use client";

import { useRouter } from "next/navigation";
import { useEffect, useTransition } from "react";
import { cx } from "@/lib/cx";
import { HERO_COOKIE, HEROES, type HeroId } from "./variants";

/** Development only: switches between the heroes and remembers the choice while the browser is open. */
export function HeroSwitch({ current }: { current: HeroId }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  useEffect(() => {
    document.cookie = `${HERO_COOKIE}=${current}; path=/; samesite=lax`;
  }, [current]);
  const go = (hero: HeroId) => {
    window.scrollTo({ top: 0, behavior: "instant" });
    start(() => router.replace(`/?hero=${hero}`));
  };
  return (
    <div role="group" aria-label="Escolher o hero (só no desenvolvimento)" data-hero-switch="" className={cx("fixed right-4 bottom-4 z-50 flex items-center gap-1 rounded-full bg-[#101e4c] p-1 pl-4 text-[13.5px] font-medium text-white shadow-popover ring-1 ring-white/20", pending && "opacity-70")}>
      Hero
      <span className="ml-1.5 flex">
        {HEROES.map((hero) => (
          <button key={hero} type="button" aria-pressed={hero === current} onClick={() => go(hero)} className={cx("size-8 rounded-full font-semibold uppercase focus-visible:outline-2 focus-visible:outline-white", hero === current ? "bg-accent text-[#101e4c]" : "hover:bg-white/15")}>
            {hero}
          </button>
        ))}
      </span>
    </div>
  );
}
