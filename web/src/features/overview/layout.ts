// How the cards of the home share its two columns. It works with estimated heights, so the server and the browser agree and nothing moves after the page loads.

/** In the order of the page: the money in the accounts with its plans, the cards with what is to be paid, then the rest; investments last, under the biggest expenses. */
export const WIDGET_KEYS = ["accounts", "budget", "reserve", "cards", "toPay", "toReceive", "top", "investments"] as const;
export type WidgetKey = (typeof WIDGET_KEYS)[number];

/** Bills shown before "Ver mais", and the most that shows at once after it: the rest scrolls inside the card. */
export const BILLS_PREVIEW = 4;
export const BILLS_LIMIT = 10;
const MAX_EXTRA_BILLS = 4;
export const BILL_HEIGHT = 58;

const GAP = 20;
/** Title row and paddings, and what is left of a folded card. */
const FRAME = 114;
const FOLDED = 94;

/** A plan that was not created yet is only a one-line invitation. */
export const planHeight = (created: boolean) => (created ? 200 : 78);
/** The investments card: a value and a line. It only shows when there is something invested. */
export const INVESTMENTS_HEIGHT = 150;

type Sizes = { accounts: number; cards: number; categories: number };

export const billsHeight = (count: number, expanded: boolean) =>
  FRAME + 42 + (count ? 10 + Math.min(count, expanded ? BILLS_LIMIT : BILLS_PREVIEW) * BILL_HEIGHT : 86) + (count > BILLS_PREVIEW ? 44 : 0);

export const listHeights = ({ accounts, cards, categories }: Sizes) => ({
  accounts: FRAME + 152 + (accounts ? accounts * 64 : 54),
  cards: FRAME + 140 + cards * 140,
  top: FRAME + (categories ? 60 + Math.max(180, categories * 54 - 14) : 146),
});

export type LayoutCard = { key: WidgetKey; height: number; open: boolean };
/** `spare`: how much shorter than the other column it is. */
export type Column = { keys: WidgetKey[]; spare: number };

/** Cards with a column of their own, whatever the heights; the others fill the shorter one. */
const SIDES: Partial<Record<WidgetKey, "left" | "right">> = { accounts: "left", reserve: "left", budget: "left", cards: "right", toPay: "right" };
const MISPLACED = 10_000;

/** Each column keeps the order of the page; the cards are shared so the columns end close together. With a single open card there is nothing to put beside it, so it takes the whole width. */
export function splitColumns(cards: LayoutCard[]): Column[] {
  if (cards.filter((c) => c.open).length < 2) return cards.length ? [{ keys: cards.map((c) => c.key), spare: 0 }] : [];
  const heightOf = (column: LayoutCard[]) => column.reduce((sum, c) => sum + GAP + (c.open ? c.height : FOLDED), 0);

  let best: Column[] = [];
  let bestCost = Infinity;
  // Every way to share them, with the first one always on the left: there are eight cards at most.
  for (let picks = 0; picks < 2 ** cards.length; picks += 2) {
    const goesRight = (i: number) => Math.floor(picks / 2 ** i) % 2 === 1;
    const left = cards.filter((_, i) => !goesRight(i));
    const right = cards.filter((_, i) => goesRight(i));
    if (![left, right].every((column) => column.some((c) => c.open))) continue;
    const gap = heightOf(right) - heightOf(left);
    const sideOf = (key: WidgetKey) => cards.findIndex((c) => c.key === key);
    const [investments, top] = [sideOf("investments"), sideOf("top")];
    // The investments sit right under the biggest expenses.
    const apart = investments >= 0 && top >= 0 && goesRight(investments) !== goesRight(top) ? 1 : 0;
    const misplaced = cards.filter((c, i) => SIDES[c.key] === (goesRight(i) ? "left" : "right")).length + apart;
    const cost = Math.abs(gap) + misplaced * MISPLACED;
    if (cost >= bestCost) continue;
    bestCost = cost;
    best = [
      { keys: left.map((c) => c.key), spare: Math.max(0, gap) },
      { keys: right.map((c) => c.key), spare: Math.max(0, -gap) },
    ];
  }
  return best;
}

/** More bills in the preview when their column would end early. */
export const billsPreview = (spare: number) => BILLS_PREVIEW + Math.min(MAX_EXTRA_BILLS, Math.floor(spare / BILL_HEIGHT));
