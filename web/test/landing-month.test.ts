import { describe, expect, it } from "vitest";
import { closingLine } from "@/features/landing/month-content";
import { DAYS, dayAt, ENTRIES, leftOver, monthAt, START } from "@/features/landing/month-data";
import { began, holds, moodOf, perform, register, tell, watch } from "@/features/landing/yel/director";
import { CELEBRATION, HOP, hop, leaping, spanOf } from "@/features/landing/yel/jump";

describe("the last day of the month", () => {
  it("leaves what the entries add up to, and it is a good number", () => {
    expect(leftOver()).toBe(ENTRIES.reduce((sum, e) => sum + e.cents, 0));
    expect(leftOver()).toBe(monthAt(DAYS).balance - START.balance);
    expect(leftOver()).toBeGreaterThan(0);
    expect(closingLine(leftOver())).toMatch(/^Mês fechado\. Sobraram R\$\s[\d.]+,\d{2}\.$/);
  });

  it("stays on day 31 for a good while at the end of the scroll", () => {
    expect(dayAt(1)).toBe(DAYS);
    expect(dayAt(0.86)).toBe(DAYS);
    expect(dayAt(0.5)).toBeLessThan(DAYS);
  });
});

describe("how Yel jumps", () => {
  const samples = (height: number) => Array.from({ length: 101 }, (_, i) => hop(i / 100, height));

  it("starts and ends on the edge and leaves it for the height asked", () => {
    const all = samples(50);
    expect(all[0].up).toBe(0);
    expect(all[100].up).toBe(0);
    expect(Math.max(...all.map((j) => j.up))).toBeCloseTo(50, 0);
  });

  it("crouches before the push, stretches in the air and squashes on landing", () => {
    const all = samples(50);
    const peak = all.findIndex((j) => j.up === Math.max(...all.map((x) => x.up)));
    expect(Math.max(...all.slice(0, 25).map((j) => j.squash))).toBeGreaterThan(0.1);
    expect(Math.min(...all.slice(25, 76).map((j) => j.squash))).toBeLessThan(-0.05);
    expect(Math.max(...all.slice(76).map((j) => j.squash))).toBeGreaterThan(0.1);
    expect(peak).toBeGreaterThan(35);
    expect(peak).toBeLessThan(65);
  });

  it("never jumps through the edge and moves without a sudden break", () => {
    const all = samples(56);
    all.forEach((j) => expect(j.up).toBeGreaterThanOrEqual(0));
    all.slice(1).forEach((j, i) => {
      expect(Math.abs(j.up - all[i].up)).toBeLessThan(6);
      expect(Math.abs(j.squash - all[i].squash)).toBeLessThan(0.08);
      expect(Math.abs(j.lift - all[i].lift)).toBeLessThan(0.2);
    });
  });

  it("holds the arms up on the way, and the whole cheer is several jumps", () => {
    expect(CELEBRATION.length).toBeGreaterThanOrEqual(3);
    expect(Math.max(...samples(50).map((j) => j.lift))).toBeGreaterThan(0.9);
    expect(spanOf(CELEBRATION)).toBeGreaterThan(2);
    expect(spanOf(HOP)).toBeLessThan(1);
  });

  it("lets every jump go up in turn, then ends", () => {
    const apexes = CELEBRATION.map((leap, i) => leaping(CELEBRATION, CELEBRATION.slice(0, i).reduce((s, l) => s + l.length, 0) + leap.length * 0.52)?.up ?? 0);
    apexes.forEach((up, i) => expect(up).toBeGreaterThan(CELEBRATION[i].height * 0.95));
    expect(apexes[0]).toBeGreaterThan(apexes[2]);
    expect(leaping(CELEBRATION, spanOf(CELEBRATION) + 0.01)).toBeNull();
  });

  it("fits in the air the strip leaves him (a hop of the cheer is at most the 30 px of room, at 64 px tall)", () => {
    const highest = Math.max(...CELEBRATION.map((l) => l.height));
    expect((highest * 64) / 136).toBeLessThanOrEqual(30);
  });
});

describe("what the sections tell Yel", () => {
  it("keeps the mood for an edge he reaches later, and reports an act when it begins", () => {
    const heard: string[] = [];
    const stop = watch((id, act) => heard.push(`${id}:${act}`));
    const leave = register("test-edge", { visible: () => "yes", middle: () => 0 });
    tell("test-edge", { mood: "glad" });
    expect(moodOf("test-edge")).toBe("glad");
    expect(holds("test-edge")).toBe(false);
    const orders: unknown[] = [];
    const quit = perform((order) => orders.push(order));
    tell("test-edge", { mood: "calm" });
    expect(moodOf("test-edge")).toBe("calm");
    expect(orders).toHaveLength(0); // he is not on this edge
    began("test-edge", "celebrate");
    expect(heard).toEqual(["test-edge:celebrate"]);
    quit();
    leave();
    stop();
    expect(moodOf("test-edge")).toBeUndefined();
  });
});
