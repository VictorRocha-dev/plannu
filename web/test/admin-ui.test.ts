import { describe, expect, it } from "vitest";
import { bytes, lastSeen, millis, percent, rate, shortDay, uptime } from "@/features/admin/format";
import { errorLevel, latencyLevel, levelsOf, shareLevel } from "@/features/admin/limits";
import { DEFAULT_QUERY, peopleHref, peopleQueryFrom, sortedBy } from "@/features/admin/people";
import { openWithoutSubscription } from "@/features/billing/gate";
import { isCurrentItem, navigation, settingsTabs, settingsTabsFor, subscriptionTab } from "@/config/navigation";
import type { ServerStatus } from "@/server/api/admin";

describe("people table in the URL", () => {
  it("falls back to the default for anything it does not understand", () => {
    expect(peopleQueryFrom({})).toEqual(DEFAULT_QUERY);
    expect(peopleQueryFrom({ ordenar: "senha", sentido: "x", pagina: "-3", q: ["a", "b"] })).toEqual({ ...DEFAULT_QUERY, search: "a" });
    expect(peopleQueryFrom({ pagina: "2.5" }).page).toBe(1);
  });

  it("reads search, sort, direction and page", () => {
    expect(peopleQueryFrom({ q: "  ana ", ordenar: "lancamentos", sentido: "asc", pagina: "3" })).toEqual({ search: "ana", sort: "lancamentos", order: "asc", page: 3 });
    expect(peopleQueryFrom({ ordenar: "nome" })).toMatchObject({ sort: "nome", order: "asc" });
    expect(peopleQueryFrom({ ordenar: "acesso" })).toMatchObject({ sort: "acesso", order: "desc" });
  });

  it("writes only what differs from the default, and reads it back", () => {
    expect(peopleHref(DEFAULT_QUERY)).toBe("/admin?secao=pessoas");
    const query = { search: "maria silva", sort: "nome" as const, order: "asc" as const, page: 2 };
    const href = peopleHref(query);
    expect(href).toBe("/admin?secao=pessoas&q=maria+silva&ordenar=nome&sentido=asc&pagina=2");
    expect(peopleQueryFrom(Object.fromEntries(new URL(href, "http://x").searchParams))).toEqual(query);
  });

  it("sorts a column its natural way first, turns it around on the second click and goes back to page 1", () => {
    const start = { ...DEFAULT_QUERY, page: 4 };
    expect(sortedBy(start, "nome")).toMatchObject({ sort: "nome", order: "asc", page: 1 });
    expect(sortedBy(sortedBy(start, "nome"), "nome")).toMatchObject({ sort: "nome", order: "desc" });
    expect(sortedBy(start, "cadastro")).toMatchObject({ sort: "cadastro", order: "asc" });
    expect(sortedBy(start, "anexos")).toMatchObject({ order: "desc" });
  });
});

describe("numbers of the panel", () => {
  it("formats sizes, shares and times in pt-BR", () => {
    expect(bytes(512)).toBe("512 B");
    expect(bytes(38_400_000)).toBe("38,4 MB");
    expect(bytes(1_234_000_000)).toBe("1,2 GB");
    expect(percent(0.4213)).toBe("42%");
    expect(percent(0.004)).toBe("<1%");
    expect(percent(0)).toBe("0%");
    expect(rate(0.0042)).toBe("0,4%");
    expect(millis(87.4)).toBe("87 ms");
    expect(millis(1250)).toBe("1,3 s");
    expect(uptime(93_784)).toBe("1 dia, 2 h");
    expect(uptime(11_520)).toBe("3 h 12 min");
    expect(uptime(20)).toBe("1 min");
    expect(shortDay("2026-12-05")).toBe("05/12");
  });

  it("says when someone was last seen, in Brasília time", () => {
    const now = new Date("2026-12-22T15:00:00Z");
    expect(lastSeen(null, now)).toBe("Sem acesso");
    expect(lastSeen("2026-12-22T12:20:00Z", now)).toBe("Hoje, 09:20");
    expect(lastSeen("2026-12-21T12:20:00Z", now)).toBe("Ontem, 09:20");
    expect(lastSeen("2026-12-18T12:20:00Z", now)).toBe("18/12/2026");
    // 01:00 UTC is still the day before in Brasília.
    expect(lastSeen("2026-12-22T01:00:00Z", now)).toBe("Ontem, 22:00");
  });
});

const status = (over: Partial<{ heap: [number, number]; host: [number, number]; disk: [number, number]; pool: [number, number, number]; error: number; p95: number | null; cpu: number | null }> = {}): ServerStatus => ({
  at: "2026-12-22T15:00:00Z",
  version: "1.0.0",
  javaVersion: "25",
  uptimeSeconds: 100,
  cpu: { cores: 4, processLoad: over.cpu ?? 0.1, hostLoad: 0.2 },
  memory: { heapUsedBytes: (over.heap ?? [100, 1000])[0], heapMaxBytes: (over.heap ?? [100, 1000])[1], hostTotalBytes: (over.host ?? [1000, 1000])[1], hostFreeBytes: (over.host ?? [500, 1000])[0] },
  disk: { totalBytes: (over.disk ?? [500, 1000])[1], freeBytes: (over.disk ?? [500, 1000])[0] },
  database: { sizeBytes: 1, biggestTables: [] },
  pool: { active: (over.pool ?? [1, 10, 0])[0], idle: 0, total: 1, max: (over.pool ?? [1, 10, 0])[1], waiting: (over.pool ?? [1, 10, 0])[2] },
  requests: { count: 10, errors: 0, errorRate: over.error ?? 0, meanMillis: 10, p95Millis: over.p95 === undefined ? 50 : over.p95 },
});

describe("when the server is near a limit", () => {
  it("warns at 75% and 90%, and says nothing when the host did not answer", () => {
    expect([0.5, 0.75, 0.9, 1].map(shareLevel)).toEqual(["ok", "warn", "danger", "danger"]);
    expect(shareLevel(null)).toBe("ok");
  });

  it("watches errors and latency too", () => {
    expect([0, 0.01, 0.05].map(errorLevel)).toEqual(["ok", "warn", "danger"]);
    expect([null, 200, 1000, 3000].map(latencyLevel)).toEqual(["ok", "ok", "warn", "danger"]);
  });

  it("is all fine for a calm server", () => {
    const { overall, levels } = levelsOf(status());
    expect(overall).toBe("ok");
    expect(Object.values(levels).every((l) => l === "ok")).toBe(true);
  });

  it("flags the disk that is almost full and the pool with people waiting", () => {
    const full = levelsOf(status({ disk: [60, 1000] }));
    expect(full.levels.disk).toBe("danger");
    expect(full.overall).toBe("danger");
    const waiting = levelsOf(status({ pool: [1, 10, 2] }));
    expect(waiting.levels.pool).toBe("warn");
    expect(levelsOf(status({ heap: [800, 1000] })).levels.memory).toBe("warn");
  });

  it("does not divide by a heap with no maximum", () => {
    expect(levelsOf(status({ heap: [100, -1] })).shares.heap).toBeNull();
  });
});

describe("the account that never paid", () => {
  it("may open its subscription page, the public pages and its own account, and nothing of the app", () => {
    for (const path of ["/assinatura", "/assinatura/sucesso", "/precos", "/termos", "/privacidade", "/login", "/criar-conta", "/conta", "/api/auth/session"]) expect(openWithoutSubscription(path), path).toBe(true);
    for (const path of ["/", "/lancamentos", "/contas", "/configuracoes", "/admin", "/onboarding", "/assinaturas", "/conta/x"]) expect(openWithoutSubscription(path), path).toBe(false);
  });
});

describe("Assinatura as a tab of Configurações", () => {
  it("sits before the general tab where the server charges, and is absent when self-hosted", () => {
    expect(settingsTabsFor(true).map((t) => t.label)).toEqual(["Contas", "Cartões", "Categorias", "Tags", "Open Finance", "Assinatura", "Gerais"]);
    expect(settingsTabsFor(false)).toEqual(settingsTabs);
  });

  it("keeps Configurações current on it, and the app menu has no item of its own for it", () => {
    const settings = navigation.find((item) => item.key === "settings")!;
    expect(isCurrentItem(subscriptionTab.href, settings)).toBe(true);
    expect(navigation.some((item) => item.href === "/assinatura")).toBe(false);
  });
});

describe("account that never paid", () => {
  it("is locked on the subscription page only while its status is none", async () => {
    const { lockedOnSubscription } = await import("@/features/billing/gate");
    expect(lockedOnSubscription({ status: "none" })).toBe(true);
    expect(lockedOnSubscription({ status: "active" })).toBe(false);
    expect(lockedOnSubscription({ status: "comp" })).toBe(false);
    expect(lockedOnSubscription(null)).toBe(false);
  });
});
