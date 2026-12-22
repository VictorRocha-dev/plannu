"use client";

import { useCallback, useEffect, useReducer, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import { SECTION_IDS } from "../content";
import { WRAP } from "../layout";
import { cast, holds, register, subscribe } from "../yel/director";
import { IsoMap } from "./IsoMap";
import { LAYOUTS } from "./layout";
import { CYCLE_MS, ISLAND_IDS, ISLANDS, MAP_COPY, nextIsland, type IslandId } from "./map-content";
import { IslandCard, IslandChips, IslandList } from "./MapPanel";
import { usePrefersReducedMotion } from "./use-reduced-motion";
import "./map.css";

const PLACE = "map";
/** True while the director has given Yel to the map. Before the page is interactive he is simply there. */
function useYelHere() {
  return useSyncExternalStore(subscribe, () => holds(PLACE), () => true);
}

/**
 * The map joins the director as one more place Yel can be: when his spot on the slab is on screen he is here and nowhere else.
 * Of the two drawings (wide and compact) only the one on screen has a Yel with a size.
 */
function useMapPlace(stage: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const spot = () => [...el.querySelectorAll<SVGGElement>("[data-yel=map]")].map((yel) => yel.getBoundingClientRect()).find((box) => box.height > 0);
    const visible = () => {
      const box = el.getBoundingClientRect();
      if (!box.height || box.bottom <= 0 || box.top >= innerHeight) return "no" as const;
      const yel = spot();
      return yel && yel.top >= 60 && yel.bottom <= innerHeight - 12 ? ("yes" as const) : ("partly" as const);
    };
    const middle = () => {
      const yel = spot();
      return yel ? yel.bottom : el.getBoundingClientRect().top;
    };
    const leave = register(PLACE, { visible, middle });
    cast();
    return leave;
  }, [stage]);
}

/** Whether the section is on screen, and whether the tab is. */
function useWatching(target: RefObject<HTMLElement | null>) {
  const [seen, setSeen] = useState(false);
  const [tab, setTab] = useState(true);
  useEffect(() => {
    const el = target.current;
    if (!el) return;
    const watch = new IntersectionObserver(([entry]) => setSeen(entry.isIntersecting));
    watch.observe(el);
    const change = () => setTab(!document.hidden);
    document.addEventListener("visibilitychange", change);
    return () => {
      watch.disconnect();
      document.removeEventListener("visibilitychange", change);
    };
  }, [target]);
  return seen && tab;
}

type Choice = { active: IslandId; hops: number };
/** Each change of island counts one hop of Yel. */
const chosen = (state: Choice, id: IslandId): Choice => (id === state.active ? state : { active: id, hops: state.hops + 1 });

/**
 * The map: an isometric slab with Yel on it and seven islands around, one for each part of the app. One is chosen at a time, by a
 * click on it or on its button; until the visitor chooses, they follow one another. The text under the map says the same things.
 */
export function MapSection() {
  const [{ active, hops }, go] = useReducer(chosen, { active: ISLAND_IDS[0], hops: 0 });
  const [auto, setAuto] = useState(true);
  const reduced = usePrefersReducedMotion();
  const section = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const watching = useWatching(section);
  const yelHere = useYelHere();
  useMapPlace(stage);

  useEffect(() => {
    if (!auto || reduced || !watching) return;
    const timer = setTimeout(() => go(nextIsland(active)), CYCLE_MS);
    return () => clearTimeout(timer);
  }, [auto, reduced, watching, active]);

  // Stable, so the islands that did not change are not drawn again.
  const choose = useCallback((id: IslandId) => {
    setAuto(false);
    go(id);
  }, []);
  const island = ISLANDS.find((item) => item.id === active) ?? ISLANDS[0];

  return (
    <section ref={section} id={SECTION_IDS.features} aria-labelledby="map-title" className="map-section relative pb-14 sm:pb-16">
      <div className={WRAP}>
        <h2 id="map-title" className="sr-only">
          {MAP_COPY.title}
        </h2>
        <IslandList />
        <div ref={stage} className="relative">
          <div className="map-aside max-lg:hidden">
            <IsoMap layout={LAYOUTS.wide} active={active} onPick={choose} hops={hops} yelShown={yelHere} className="map-wide" />
          </div>
          <IsoMap layout={LAYOUTS.compact} active={active} onPick={choose} hops={hops} yelShown={yelHere} className="map-tall mx-auto max-sm:-mx-5 max-sm:w-[calc(100%+40px)] max-sm:max-w-none lg:hidden" />
          <IslandCard island={island} polite={!auto} className="mx-auto mt-4 max-w-[420px] sm:max-w-[680px] lg:max-w-[840px] sm:max-xl:min-h-[118px] xl:absolute xl:right-0 xl:-bottom-4 xl:mt-0 xl:w-[256px]" />
        </div>
        <IslandChips active={active} onPick={choose} auto={auto} onToggle={() => setAuto((on) => !on)} canPlay={!reduced} />
        <p className="map-aside map-hint mt-3 text-center text-[14px] text-ink-muted">{MAP_COPY.hint}</p>
      </div>
    </section>
  );
}
