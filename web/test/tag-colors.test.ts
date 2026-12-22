import { expect, it } from "vitest";
import { tagColorIndex } from "@/domain/tag-colors";
import { tagSection } from "@/domain/reports";
import { tagPaint } from "@/features/reports/series";
import type { ReportRow } from "@/domain/reports";

const ids = ["0192f5a0-0000-7000-8000-000000000001", "0192f5a0-0000-7000-8000-000000000002", "0192f5a0-0000-7000-8000-000000000003"];

it("gives a tag the same index every time, inside the palette", () => {
  for (const id of ids) {
    expect(tagColorIndex(id, 10)).toBe(tagColorIndex(id, 10));
    expect(tagColorIndex(id, 10)).toBeGreaterThanOrEqual(0);
    expect(tagColorIndex(id, 10)).toBeLessThan(10);
  }
  expect(new Set(Array.from({ length: 200 }, (_, i) => tagColorIndex(`0192f5a0-0000-7000-8000-${String(i).padStart(12, "0")}`, 10))).size).toBeGreaterThan(5);
});

it("does not recolour the other tags when one is deleted", () => {
  const row = (tag_ids: string): ReportRow => ({ id: "r", type: "expense", description: "x", amount_cents: -100, date: "2026-12-01", report_date: "2026-12-01", paid: 1, account_id: null, to_account_id: null, card_id: null, invoice_month: null, category_id: null, notes: null, series_id: null, series_kind: null, installment_number: null, installment_total: null, tag_ids, budget_rule: null, budget_part_id: null, attachment_count: 0, reserve_kind: null, investment_kind: null }) as unknown as ReportRow;
  const rows = [row(ids.join(","))];
  const all = ids.map((id, i) => ({ id, name: `t${i}` }));
  const before = tagSection(rows, all, "expense");
  const after = tagSection(rows, all.slice(1), "expense");
  const colors = (s: typeof before) => Object.fromEntries(s.groups.map((g) => [g.key, [g.color, tagPaint(g)]]));
  const kept = colors(after);
  for (const [key, value] of Object.entries(kept)) expect(colors(before)[key]).toEqual(value);
  expect(Object.keys(kept)).toHaveLength(2);
});
