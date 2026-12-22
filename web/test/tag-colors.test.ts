import { expect, it } from "vitest";
import type { ReportGroup } from "@/domain/reports";
import { tagColorIndex } from "@/domain/tag-colors";
import { tagPaint } from "@/features/reports/series";

const ids = ["0192f5a0-0000-7000-8000-000000000001", "0192f5a0-0000-7000-8000-000000000002", "0192f5a0-0000-7000-8000-000000000003"];

it("gives a tag the same index every time, inside the palette", () => {
  for (const id of ids) {
    expect(tagColorIndex(id, 10)).toBe(tagColorIndex(id, 10));
    expect(tagColorIndex(id, 10)).toBeGreaterThanOrEqual(0);
    expect(tagColorIndex(id, 10)).toBeLessThan(10);
  }
  expect(new Set(Array.from({ length: 200 }, (_, i) => tagColorIndex(`0192f5a0-0000-7000-8000-${String(i).padStart(12, "0")}`, 10))).size).toBeGreaterThan(5);
});

it("paints a tag by its own id, so deleting another tag does not recolour it", () => {
  const paint = (key: string) => tagPaint({ key } as ReportGroup);
  const withAll = ids.map(paint);
  const withoutFirst = ids.slice(1).map(paint);
  expect(withoutFirst).toEqual(withAll.slice(1));
});
