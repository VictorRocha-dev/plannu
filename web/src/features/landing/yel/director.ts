// The one Yel of the page. Every edge he can stand on (Perch) registers here; only one has him at a time, and it keeps him until
// it has left the screen. The sections speak to him through `tell`, without knowing where he is.

export type Act = "wave" | "nod" | "cheer" | "look" | "celebrate" | "hop";
/** How he feels: glad shows the wide smile, and he hops now and then. */
export type Mood = "calm" | "glad";
export type Order = { /** Where to go on the edge, 0 to 1. */ to?: number; act?: Act; mood?: Mood };
type Entry = { visible: () => "no" | "partly" | "yes"; middle: () => number };

const perches = new Map<string, Entry>();
const listeners = new Set<() => void>();
/** The last place each edge was given, for when he arrives there later. */
const places = new Map<string, number>();
/** How each edge last said he feels, for when he arrives there later. */
const moods = new Map<string, Mood>();
/** Who carries out what he is told, while he is on stage. */
let performer: ((order: Order) => void) | null = null;
let holder: string | null = null;
let waiting: { id: string; since: number } | null = null;
let queued: ReturnType<typeof setTimeout> | undefined;

/** An edge has to stay in view this long before he shows up, so a fast scroll does not make him pop up everywhere. */
const SETTLE = 260;

const give = (id: string | null) => {
  if (holder === id) return;
  holder = id;
  listeners.forEach((listener) => listener());
};

/** Decides who has him. Called when the page moves; cheap, a handful of rectangles. */
export function cast(now = performance.now()): void {
  clearTimeout(queued);
  const current = holder ? perches.get(holder) : undefined;
  if (current && current.visible() !== "no") return;
  if (holder) give(null);
  const middle = innerHeight / 2;
  const next = [...perches].filter(([, p]) => p.visible() === "yes").sort(([, a], [, b]) => Math.abs(a.middle() - middle) - Math.abs(b.middle() - middle))[0]?.[0];
  if (!next) {
    waiting = null;
    return;
  }
  if (waiting?.id !== next) waiting = { id: next, since: now };
  if (now - waiting.since >= SETTLE) {
    waiting = null;
    give(next);
  } else queued = setTimeout(() => cast(), SETTLE);
}

export function register(id: string, entry: Entry): () => void {
  perches.set(id, entry);
  return () => {
    perches.delete(id);
    places.delete(id);
    moods.delete(id);
    if (holder === id) give(null);
  };
}

export const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
export const holds = (id: string) => holder === id;
export const placeOf = (id: string) => places.get(id);
export const moodOf = (id: string) => moods.get(id);

export function tell(id: string, order: Order): void {
  if (order.to !== undefined) places.set(id, order.to);
  if (order.mood) moods.set(id, order.mood);
  if (holder === id) performer?.(order);
}

const watchers = new Set<(id: string, act: Act) => void>();
/** Hears when an act really begins on an edge (after the walk to its place), to time what goes with it. */
export const watch = (listener: (id: string, act: Act) => void) => {
  watchers.add(listener);
  return () => void watchers.delete(listener);
};
export const began = (id: string, act: Act) => watchers.forEach((listener) => listener(id, act));

export function perform(act: (order: Order) => void): () => void {
  performer = act;
  return () => {
    if (performer === act) performer = null;
  };
}
