// Three heroes to choose from. The choice exists only outside production, where everybody gets DEFAULT_HERO.

export const HEROES = ["a", "b", "c"] as const;
export type HeroId = (typeof HEROES)[number];
/** The one the public sees. */
export const DEFAULT_HERO: HeroId = "b";
export const HERO_COOKIE = "plannu_hero";

/** The hero of a visit: the address (?hero=b), then what was chosen before, then the default. */
export function chooseHero(asked: unknown, remembered: string | undefined, production = process.env.NODE_ENV === "production"): HeroId {
  if (production) return DEFAULT_HERO;
  return [asked, remembered].find((value): value is HeroId => HEROES.includes(value as HeroId)) ?? DEFAULT_HERO;
}
