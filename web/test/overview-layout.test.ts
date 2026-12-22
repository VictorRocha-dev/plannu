import { describe, expect, it } from "vitest";
import { BILLS_PREVIEW, billsHeight, billsPreview, INVESTMENTS_HEIGHT, listHeights, planHeight, splitColumns, WIDGET_KEYS, type LayoutCard, type WidgetKey } from "@/features/overview/layout";

const lists = listHeights({ accounts: 3, cards: 2, categories: 5 });
const HEIGHTS = { toPay: billsHeight(21, false), toReceive: billsHeight(3, false), ...lists, budget: planHeight(true), reserve: planHeight(true), investments: INVESTMENTS_HEIGHT };
type Key = keyof typeof HEIGHTS;
const KEYS: Key[] = [...WIDGET_KEYS];

const cards = (keys: Key[], folded: Key[] = [], heights: Partial<typeof HEIGHTS> = {}): LayoutCard[] => keys.map((key) => ({ key, height: { ...HEIGHTS, ...heights }[key], open: !folded.includes(key) }));
const keysOf = (input: LayoutCard[]) => splitColumns(input).map((c) => c.keys);
const subsets = (keys: Key[]) => Array.from({ length: 2 ** keys.length }, (_, n) => keys.filter((_, i) => (n >> i) & 1));

describe("splitColumns", () => {
  it("puts each card once, in every combination of shown and folded cards", () => {
    for (const shown of subsets(KEYS)) {
      for (const folded of subsets(shown)) {
        const columns = splitColumns(cards(shown, folded));
        expect(columns.flatMap((c) => c.keys).sort()).toEqual([...shown].sort());
        const open = (keys: WidgetKey[]) => keys.some((k) => !folded.includes(k as Key));
        if (shown.length - folded.length > 1) expect(columns.map((c) => open(c.keys))).toEqual([true, true]);
        else expect(columns.length).toBe(shown.length ? 1 : 0);
      }
    }
  });

  it("keeps the plans under the accounts and the bills to pay under the cards, whatever the heights", () => {
    const sizes: Partial<typeof HEIGHTS>[] = [{}, { budget: planHeight(false), reserve: planHeight(false) }, { accounts: 1200 }, { toPay: billsHeight(21, true) }, { cards: 1500 }];
    for (const heights of sizes) {
      const [left, right] = keysOf(cards(KEYS, [], heights));
      expect(left.slice(0, 3)).toEqual(["accounts", "budget", "reserve"]);
      expect(right.slice(0, 2)).toEqual(["cards", "toPay"]);
    }
  });

  it("puts the investments right under the biggest expenses, whatever the heights", () => {
    for (const heights of [{}, { accounts: 1200 }, { toPay: billsHeight(21, true) }, { cards: 1500 }]) {
      const column = keysOf(cards(KEYS, [], heights)).find((keys) => keys.includes("top"))!;
      expect(column.slice(column.indexOf("top"))).toEqual(["top", "investments"]);
    }
  });

  it("ends the columns close together", () => {
    for (const heights of [{}, { toPay: billsHeight(21, true) }, { accounts: listHeights({ accounts: 8, cards: 0, categories: 0 }).accounts }]) {
      const spare = Math.max(...splitColumns(cards(KEYS, [], heights)).map((c) => c.spare));
      expect(spare).toBeLessThan(400);
    }
  });


  it("rebalances when a card folds", () => {
    // The investments card only shows once something is invested: the home before that, and after.
    const before = KEYS.filter((k) => k !== "investments");
    expect(keysOf(cards(before, ["toPay"]))).not.toEqual(keysOf(cards(before)));
    expect(keysOf(cards(KEYS, ["top"]))).not.toEqual(keysOf(cards(KEYS)));
  });
});

describe("billsPreview", () => {
  it("shows more bills only when there is room for a whole one", () => {
    expect(billsPreview(0)).toBe(BILLS_PREVIEW);
    expect(billsPreview(57)).toBe(BILLS_PREVIEW);
    expect(billsPreview(120)).toBe(BILLS_PREVIEW + 2);
    expect(billsPreview(5000)).toBe(BILLS_PREVIEW + 4);
  });
});
