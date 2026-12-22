import { describe, expect, it } from "vitest";
import { formatBRL } from "@/domain/money";
import { STEPS } from "@/features/landing/organize-content";
import { beatAt, FINISHED, LENGTH, RESOLVED_AT, RESULT_AT, rowAt, sameBeat, tickAt, WORK_START } from "@/features/landing/organize-timeline";
import { BEFORE, LINES, lineOf, linesOf, outcome, PART, SOURCES, STEP_LINES, STEP_ORDER } from "@/features/landing/statement";
import { PARTS, START } from "@/features/landing/month-data";

describe("the statement of the organize section", () => {
  it("only offers files the import reads, and every line belongs to one", () => {
    expect(SOURCES.map((s) => s.file).sort()).toEqual([".csv", ".csv", ".ofx"]);
    expect(LINES.every((l) => SOURCES.some((s) => s.id === l.source))).toBe(true);
    expect(SOURCES.flatMap((s) => linesOf(s.id))).toHaveLength(LINES.length);
  });

  it("writes the amounts of the file the way the cents say", () => {
    for (const line of LINES) {
      const written = Number(line.value.replace(",", "."));
      expect(Math.round(written * 100)).toBe(line.cents);
    }
  });

  it("shows each step on a line that really has what the step finds", () => {
    expect(STEP_ORDER.every((step) => STEPS[step])).toBe(true);
    expect(lineOf(STEP_LINES.installment).installment).toEqual({ number: 3, total: 10 });
    expect(lineOf(STEP_LINES.installment).raw).toContain("03/10");
    expect(lineOf(STEP_LINES.duplicate).duplicate).toBe(true);
    expect(LINES.filter((l) => l.duplicate)).toHaveLength(1);
  });

  it("adds up: what is saved moves the accounts, the card and the budget part by exactly its lines", () => {
    const o = outcome();
    expect(o.saved).toHaveLength(LINES.length - 1);
    expect(o.skipped).toBe(1);
    // Card lines go to the bill, so only the account lines change the balance.
    expect(o.balance - o.balanceBefore).toBe(lineOf("salary").cents + lineOf("rent").cents);
    expect(o.checking + o.savings).toBe(o.balance);
    expect(o.checking).toBe(BEFORE.checking + o.checkingChange);
    expect(o.income - o.expenses).toBe(o.saved.reduce((sum, l) => sum + l.cents, 0));
    expect(o.partUsed).toBe(-lineOf("market").cents);
    expect(o.partUsed).toBeLessThan(PART.limit);
  });

  it("draws a line that starts at the old balance and ends at the new one", () => {
    const { series, balanceBefore, balance } = outcome();
    expect(series[0]).toBe(balanceBefore);
    expect(series.at(-1)).toBe(balance);
  });

  it("starts from the same account balance as the month of the next section, and the same budget part", () => {
    expect(BEFORE.checking).toBe(START.balance);
    expect(PARTS.find((p) => p.name === PART.name)?.limit).toBe(PART.limit);
    expect(formatBRL(outcome().balance)).toMatch(/^R\$ [\d.]+,\d{2}$/);
  });
});

describe("the script of the flow", () => {
  it("hands the stage from the files to the work to the result, in order", () => {
    expect(beatAt(0).phase).toBe(1);
    expect(beatAt(WORK_START).phase).toBe(2);
    expect(beatAt(rowAt(0)).phase).toBe(3);
    expect(beatAt(0)).toMatchObject({ done: 0, rows: 0, result: false, resolved: false });
  });

  it("ticks the steps one by one and brings the entries one by one", () => {
    expect(beatAt(tickAt(0) - 1).done).toBe(0);
    STEP_ORDER.forEach((_, i) => expect(beatAt(tickAt(i)).done).toBe(i + 1));
    LINES.forEach((_, i) => expect(beatAt(rowAt(i)).rows).toBe(i + 1));
    for (let i = 1; i < STEP_ORDER.length; i++) expect(tickAt(i)).toBeGreaterThan(tickAt(i - 1));
  });

  it("only moves forward, finishes before it loops and rests on the result", () => {
    let last = beatAt(0);
    for (let ms = 0; ms < LENGTH; ms += 50) {
      const now = beatAt(ms);
      expect(now.phase).toBeGreaterThanOrEqual(last.phase);
      expect(now.done).toBeGreaterThanOrEqual(last.done);
      expect(now.rows).toBeGreaterThanOrEqual(last.rows);
      last = now;
    }
    expect(RESULT_AT).toBeGreaterThan(rowAt(LINES.length - 1));
    expect(RESOLVED_AT).toBeGreaterThan(RESULT_AT);
    expect(LENGTH - RESOLVED_AT).toBeGreaterThan(3000);
    expect(sameBeat(beatAt(LENGTH - 1), FINISHED)).toBe(true);
  });
});
