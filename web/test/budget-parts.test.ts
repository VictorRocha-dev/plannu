import { describe, expect, it } from "vitest";
import type { PartStatus } from "@/domain/budget";
import { committedPercent, partText, pendingText, takenPercent, usageText } from "@/features/budget/parts";

const plain = (text: string | null) => text?.replaceAll("\u00a0", " ");
const status = (over: Partial<PartStatus>): PartStatus => ({ limit_cents: 100_000, used_cents: 20_000, pending_cents: 30_000, left_cents: 80_000, after_pending_cents: 50_000, over_cents: 0, ...over });

describe("used and committed in a part of the budget", () => {
  it("says what is used, committed, free and free after the committed", () => {
    expect(plain(usageText("spending", status({})))).toBe("R$ 200 usados de R$ 1.000");
    expect(plain(partText("spending", status({})))).toBe("R$ 800 livres");
    expect(plain(pendingText("spending", status({})))).toBe("R$ 300 comprometidos, R$ 500 livres depois");
  });

  it("draws the committed after the used", () => {
    expect(takenPercent("spending", status({}))).toBeCloseTo(20);
    expect(committedPercent("spending", status({}))).toBeCloseTo(50);
  });

  it("warns when the committed does not fit, with the bar full", () => {
    const tight = status({ pending_cents: 100_000, after_pending_cents: -20_000 });
    expect(plain(pendingText("spending", tight))).toBe("R$ 1.000 comprometidos, faltam R$ 200");
    expect(committedPercent("spending", tight)).toBe(100);
  });

  it("says nothing about committed when all is paid", () => {
    const paid = status({ pending_cents: 0, after_pending_cents: 80_000 });
    expect(pendingText("spending", paid)).toBeNull();
    expect(committedPercent("spending", paid)).toBeCloseTo(20);
  });
});
