import type { ServerStatus } from "@/server/api/admin";

// When a number of the server deserves attention. The levels come with a word and an icon in the screen, never by color alone.

export type Level = "ok" | "warn" | "danger";

/** A share of something finite (CPU, memory, disk, pool). */
export const WARN_AT = 0.75;
export const DANGER_AT = 0.9;

export const shareLevel = (share: number | null): Level => (share === null ? "ok" : share >= DANGER_AT ? "danger" : share >= WARN_AT ? "warn" : "ok");

/** 5xx over all requests: 1% is worth a look, 5% is an outage in the making. */
export const errorLevel = (ratio: number): Level => (ratio >= 0.05 ? "danger" : ratio >= 0.01 ? "warn" : "ok");

/** The 95th percentile of the last 30 minutes. */
export const latencyLevel = (millis: number | null): Level => (millis === null ? "ok" : millis >= 3000 ? "danger" : millis >= 1000 ? "warn" : "ok");

export const worst = (...levels: Level[]): Level => (levels.includes("danger") ? "danger" : levels.includes("warn") ? "warn" : "ok");

const ratio = (used: number, total: number) => (total > 0 ? Math.min(1, Math.max(0, used / total)) : null);

/** The shares of what the server can run out of, from one reading. Null: the host did not say. */
export function sharesOf(s: ServerStatus) {
  return {
    cpuProcess: s.cpu.processLoad,
    cpuHost: s.cpu.hostLoad,
    heap: ratio(s.memory.heapUsedBytes, s.memory.heapMaxBytes),
    hostMemory: ratio(s.memory.hostTotalBytes - s.memory.hostFreeBytes, s.memory.hostTotalBytes),
    disk: ratio(s.disk.totalBytes - s.disk.freeBytes, s.disk.totalBytes),
    pool: ratio(s.pool.active, s.pool.max),
  };
}

/** Every level of a reading, and the worst of them (for the line at the top of the section). */
export function levelsOf(s: ServerStatus) {
  const shares = sharesOf(s);
  const levels = {
    cpu: worst(shareLevel(shares.cpuProcess), shareLevel(shares.cpuHost)),
    memory: worst(shareLevel(shares.heap), shareLevel(shares.hostMemory)),
    disk: shareLevel(shares.disk),
    pool: s.pool.waiting > 0 ? worst("warn", shareLevel(shares.pool)) : shareLevel(shares.pool),
    errors: errorLevel(s.requests.errorRate),
    latency: latencyLevel(s.requests.p95Millis),
  };
  return { shares, levels, overall: worst(...Object.values(levels)) };
}
