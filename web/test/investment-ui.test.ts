import { describe, expect, it } from "vitest";
import type { Account } from "@/domain/types";
import { axisPrice, pointLabel, priceTicks } from "@/features/investments/chart";
import { assetPath, CLASS_INFO, classFromSlug } from "@/features/investments/classes";
import { easeOut, MOTION_MS } from "@/features/investments/motion";
import { COMPARE_MIN_DAYS, FEW_POINTS, periodDays, periodWords } from "@/features/investments/home/evolution";
import { isMarketOpen, quoteLine } from "@/features/investments/market-status";
import { classShares, concentration, dayRatio, filterHoldings, monthlyDividends, pointIndexOf, portfolioMovers, sectorOf, sectorShares } from "@/features/investments/portfolio-view";
import { followTerms } from "@/features/investments/classes";
import { defaultSide, sideFrom, sideNote, sideValue, spareOf } from "@/features/investments/moves";
import { realName, changeText, cleanQuantity, dayLabel, dayText, groupHoldings, holdingDetail, maskedMoney, maskedSigned, priceInput, quantityText, readQuantity, signedMoney, signedPercent, valueNote, yieldText } from "@/features/investments/text";
import type { Holding, Portfolio } from "@/server/api/investments";

const TODAY = "2026-12-14";

const holding = (patch: Partial<Holding>): Holding =>
  ({ id: "1", account_id: "10", account_name: "XP - Investimentos", class: "stock", name: "Petrobras PN", symbol: "PETR4", product: null, terms: null, quantity: 10, average_price: 30, price: 32, price_state: "live", price_at: "2026-12-14T15:00:00Z", cost_cents: 30_000, value_cents: 32_000, result_cents: 2_000, day_cents: 100, realized_cents: 0, dividends_cents: 0, closed: false, valued_on: null, moves: [], ...patch }) as Holding;

const account = (id: string, patch: Partial<Account> = {}): Account => ({ id, name: `Conta ${id}`, kind: "checking", institution: null, color: null, balance_cents: 0, include_in_total: 1, archived: 0, ...patch }) as Account;

describe("words of the investments page", () => {
  it("signs results and never shows a sign on zero", () => {
    expect(signedMoney(1_250)).toBe("+ R$ 12,50");
    expect(signedMoney(-350)).toBe("- R$ 3,50");
    expect(signedMoney(0)).toBe("R$ 0,00");
    expect(signedPercent(0.0325)).toBe("+3,25%");
    expect(signedPercent(-0.015)).toBe("-1,5%");
  });

  it("writes the year only when it is not this one", () => {
    expect(dayText("2026-03-05", TODAY)).toBe("05/03");
    expect(dayText("2025-03-05", TODAY)).toBe("05/03/2025");
  });

  it("says how fixed income yields", () => {
    expect(yieldText({ index: "cdi", rate: 1.1, maturity: null })).toBe("110% do CDI");
    expect(yieldText({ index: "ipca", rate: 0.06, maturity: null })).toBe("IPCA + 6% ao ano");
    expect(yieldText({ index: "savings", rate: 0, maturity: null })).toBe("Rende como a poupança");
  });

  it("shows quantity times the price of today", () => {
    // Today's price: quantity times it is the value shown above the line.
    expect(holdingDetail(holding({}))).toBe("10 ações × R$ 32,00");
    expect(holdingDetail(holding({ quantity: 1 }))).toBe("1 ação × R$ 32,00");
    expect(holdingDetail(holding({ price: null }))).toBe("10 ações × R$ 30,00");
    expect(holdingDetail(holding({ class: "crypto", symbol: "BTC", quantity: 1.5, price: 262_330.9 }))).toBe("1,5 BTC × R$ 262.330,90");
  });

  it("explains a value that is not today's price", () => {
    expect(valueNote(holding({}), TODAY)).toBeNull();
    expect(valueNote(holding({ price_state: "old", price_at: "2026-12-11T20:00:00Z" }), TODAY)).toBe("Preço de 11/12");
    expect(valueNote(holding({ price_state: "none", price: null }), TODAY)).toBe("Sem preço agora, mostrando o que você investiu");
    expect(valueNote(holding({ class: "fixed", terms: { index: "cdi", rate: 1, maturity: "2026-11-30" } }), TODAY)).toBe("Venceu em 30/11");
  });

  it("calls the change of the day by what it is", () => {
    expect(dayLabel({ holdings: [holding({})] }, TODAY)).toBe("Hoje");
    expect(dayLabel({ holdings: [holding({ price_at: "2026-12-12T20:00:00Z" })] }, TODAY)).toBe("No último pregão");
  });

  it("groups by kind, the largest kind first", () => {
    const groups = groupHoldings([holding({ id: "1", value_cents: 100 }), holding({ id: "2", class: "fixed", value_cents: 500 }), holding({ id: "3", value_cents: 200 })], ["fixed", "stock"]);
    expect(groups.map((g) => [g.class, g.value_cents])).toEqual([
      ["fixed", 500],
      ["stock", 300],
    ]);
  });
});

describe("quantity typing", () => {
  it("keeps whole numbers for shares", () => {
    expect(cleanQuantity("1.000", 0)).toBe("1000");
    expect(cleanQuantity("12,5", 0)).toBe("125");
    expect(cleanQuantity("007", 0)).toBe("7");
  });

  it("keeps up to 8 places for coins, with a comma", () => {
    expect(cleanQuantity("0,123456789", 8)).toBe("0,12345678");
    expect(cleanQuantity("0.005", 8)).toBe("0,005");
    expect(cleanQuantity(",5", 8)).toBe("0,5");
    expect(cleanQuantity("1.234,5", 8)).toBe("1234,5");
    expect(readQuantity("0,005")).toBe(0.005);
    expect(readQuantity("")).toBeNull();
  });
});

describe("terms of fixed income", () => {
  it("follows the product and the index", () => {
    const base = { product: "cdb" as const, index: "cdi" as const, rate: 1.1, maturity: "2028-01-01" };
    expect(followTerms(base, { product: "treasury" })).toEqual({ index: "selic", rate: 1 });
    expect(followTerms(base, { product: "savings" })).toEqual({ index: "savings", rate: null, maturity: "" });
    expect(followTerms(base, { index: "prefixed" })).toEqual({ rate: null });
    expect(followTerms(base, { name: "x" } as never)).toEqual({});
  });
});

describe("moves of an investment", () => {
  const nubank = account("1", { name: "Nubank" });
  const broker = account("10", { name: "XP - Investimentos", include_in_total: 0 });

  it("knows the money of the account that is not invested", () => {
    const portfolio = { accounts: [{ id: "10", balance_cents: 50_000 }], holdings: [holding({ cost_cents: 30_000 }), holding({ cost_cents: 5_000, closed: true })] } as unknown as Portfolio;
    expect(spareOf(portfolio, "10")).toBe(20_000);
  });

  it("starts each move where the money usually is", () => {
    expect(defaultSide("buy", holding({}), [nubank, broker], 100)).toEqual({ type: "here" });
    expect(defaultSide("buy", holding({}), [nubank, broker], 0)).toEqual({ type: "account", id: "1" });
    expect(defaultSide("sell", holding({}), [nubank, broker], 0)).toEqual({ type: "here" });
    expect(defaultSide("sell", holding({ class: "fixed" }), [nubank, broker], 0)).toEqual({ type: "account", id: "1" });
    expect(defaultSide("dividend", holding({}), [nubank, broker], 0)).toEqual({ type: "here" });
    expect(defaultSide("buy", holding({ account_id: null }), [], 0)).toEqual({ type: "before" });
  });

  it("round-trips the choice of the select", () => {
    for (const side of [{ type: "here" as const }, { type: "before" as const }, { type: "account" as const, id: "7" }]) expect(sideFrom(sideValue(side))).toEqual(side);
  });

  it("says what the choice does", () => {
    expect(sideNote("dividend", { type: "here" }, "XP")).toBe("Entra como receita em XP.");
    expect(sideNote("value", { type: "here" }, "XP")).toBe("Só muda quanto ele vale. As contas não mudam.");
  });
});

describe("price chart scale", () => {
  it("stays around the prices instead of going down to zero", () => {
    expect(priceTicks(30.2, 33.9)).toEqual([30, 32, 34]);
    const flat = priceTicks(10, 10);
    expect(flat[0]).toBeLessThan(10);
    expect(flat.at(-1)).toBeGreaterThan(10);
    expect(priceTicks(0.00012, 0.00018)[0]).toBeGreaterThan(0);
  });

  it("labels small coins with their digits", () => {
    expect(axisPrice(0.000123)).toBe("R$ 0,000123");
  });
});

describe("words of the new screens", () => {
  it("counts what is held the way the market says it", () => {
    expect(quantityText("stock", 8, "PETR4")).toBe("8 ações");
    expect(quantityText("fii", 1, "HGLG11")).toBe("1 cota");
    expect(quantityText("bdr", 2, "AAPL34")).toBe("2 BDRs");
    expect(quantityText("crypto", 0.0052, "BTC")).toBe("0,0052 BTC");
  });

  it("writes a change with two decimals and its sign", () => {
    expect(changeText(0.0123)).toBe("+1,23%");
    expect(changeText(-0.005)).toBe("-0,50%");
    expect(changeText(0)).toBe("0,00%");
  });

  it("hides money behind the eye", () => {
    expect(maskedMoney(12_345, false)).toBe("R$ 123,45");
    expect(maskedMoney(12_345, true)).toBe("R$ •••••");
    expect(maskedSigned(-500, false)).toBe("- R$ 5,00");
    expect(maskedSigned(-500, true)).toBe("R$ •••••");
  });

  it("shows prices with a comma and never in exponent notation", () => {
    expect(priceInput(32.1, 2)).toBe("32,1");
    expect(priceInput(0.00000012, 8)).toBe("0,00000012");
    expect(priceInput(263093.310105, 8)).toBe("263093,310105");
    expect(priceInput(null, 2)).toBe("");
  });

  it("goes between the kinds and their addresses", () => {
    expect(assetPath("fii", "HGLG11")).toBe("/investimentos/ativo/fiis/HGLG11");
    expect(classFromSlug("cripto")).toBe("crypto");
    expect(classFromSlug("nada")).toBeNull();
  });

  it("labels the points of a chart by the range", () => {
    expect(pointLabel("2026-03-02", "1y")).toBe("02/03/2026");
    expect(pointLabel("2026-12-14T13:05:00.000Z", "1d")).toBe("10:05");
    expect(pointLabel("2026-12-14T13:05:00.000Z", "1w")).toBe("14/12 10:05");
  });
});

describe("whether the market is open", () => {
  // 14/12/2026 is a Monday; Brasília is UTC-3.
  it("follows the hours of B3 on weekdays, in Brasília", () => {
    expect(isMarketOpen("stock", new Date("2026-12-14T14:00:00Z"))).toBe(true);
    expect(isMarketOpen("stock", new Date("2026-12-14T12:30:00Z"))).toBe(false);
    expect(isMarketOpen("fii", new Date("2026-12-14T21:30:00Z"))).toBe(false);
    expect(isMarketOpen("stock", new Date("2026-12-13T14:00:00Z"))).toBe(false);
  });

  it("never closes for coins", () => {
    expect(isMarketOpen("crypto", new Date("2026-12-13T03:00:00Z"))).toBe(true);
  });

  it("says when the price is the last close", () => {
    expect(quoteLine("stock", { price: 0.64, at: "2026-12-14T21:04:00Z" }, new Date("2026-12-14T23:00:00Z"))).toBe("Mercado fechado · último fechamento R$ 0,64 (14/12, 18:04)");
    expect(quoteLine("stock", { price: 32.1, at: "2026-12-14T15:30:00Z" }, new Date("2026-12-14T15:31:00Z"))).toBe("Mercado aberto · R$ 32,10 às 12:30");
  });
});

describe("what the pages read from the portfolio", () => {
  const items = [
    holding({ id: "1", symbol: "PETR4", name: "Petrobras PN", value_cents: 40_000, cost_cents: 30_000, result_cents: 10_000, day_ratio: 0.02, sector: "Petróleo" }),
    holding({ id: "2", class: "fii", symbol: "HGLG11", name: "CSHG Logística", value_cents: 50_000, cost_cents: 60_000, result_cents: -10_000, day_ratio: -0.01, sector: "Logística" }),
    holding({ id: "3", class: "fixed", symbol: null, name: "CDB XP", value_cents: 10_000, cost_cents: 9_000, result_cents: 1_000, day_ratio: null, sector: null, terms: { index: "cdi", rate: 1, maturity: null } }),
    holding({ id: "4", symbol: "VALE3", name: "Vale ON", value_cents: 0, cost_cents: 0, result_cents: 0, day_ratio: 0, sector: "Outros" }),
  ];

  it("splits by kind and by sector, fixed income by its class", () => {
    expect(classShares(items).map((s) => [s.key, s.share])).toEqual([
      ["fii", 0.5],
      ["stock", 0.4],
      ["fixed", 0.1],
    ]);
    expect(sectorOf(items[2])).toBe("Renda fixa");
    expect(sectorOf(items[3])).toBe("Outros");
    expect(sectorShares(items).map((s) => s.label)).toEqual(["Logística", "Petróleo", "Renda fixa"]);
  });

  it("picks the highlights of the day among the quoted ones, and of the whole time among all", () => {
    const today = portfolioMovers(items, "day");
    expect(today.up.map((m) => m.holding.id)).toEqual(["1"]);
    expect(today.down.map((m) => m.holding.id)).toEqual(["2"]);
    const total = portfolioMovers(items, "total");
    expect(total.up.map((m) => m.holding.id)).toEqual(["1", "3"]);
  });

  it("gives the change of the day over what the portfolio was worth yesterday", () => {
    expect(dayRatio({ value_cents: 10_200, day_cents: 200 })).toBeCloseTo(0.02);
    expect(dayRatio({ value_cents: 10_000, day_cents: null })).toBeNull();
  });

  it("filters by text, kind and sector, and sorts", () => {
    expect(filterHoldings(items, { text: "petro", assetClass: null, sector: null, sort: "value" }).map((h) => h.id)).toEqual(["1"]);
    expect(filterHoldings(items, { text: "", assetClass: "fii", sector: null, sort: "value" }).map((h) => h.id)).toEqual(["2"]);
    expect(filterHoldings(items, { text: "", assetClass: null, sector: "Renda fixa", sort: "value" }).map((h) => h.id)).toEqual(["3"]);
    expect(filterHoldings(items, { text: "", assetClass: null, sector: null, sort: "worst" }).map((h) => h.id)[0]).toBe("2");
    expect(filterHoldings(items, { text: "", assetClass: null, sector: null, sort: "name" }).map((h) => h.id)).toEqual(["3", "2", "1", "4"]);
  });
});

describe("the numbers of the dashboard", () => {
  it("never prints NaN for a change that is not a number", () => {
    expect(changeText(Number.NaN)).toBe("—");
    expect(changeText(Number.POSITIVE_INFINITY)).toBe("—");
  });

  it("adds the proventos of each of the last 12 months, the current one last", () => {
    const dividend = (date: string, amount_cents: number) => ({ id: "1", kind: "dividend" as const, date, quantity: null, amount_cents, other_account: null, gain_cents: null });
    const months = monthlyDividends(
      [
        { moves: [dividend("2026-12-02", 1_000), dividend("2026-12-20", 500), dividend("2026-01-10", 300), dividend("2025-12-31", 999)] },
        { moves: [{ ...dividend("2026-11-05", 700), kind: "buy" as const }] },
      ],
      "2026-12-14",
    );
    expect(months).toHaveLength(12);
    expect(months[0]).toEqual({ month: "2026-01", cents: 300, count: 1 });
    expect(months[11]).toEqual({ month: "2026-12", cents: 1_500, count: 2 });
    expect(months[10].cents).toBe(0);
  });

  it("says how much the biggest investments hold", () => {
    const items = [10, 40, 20, 5, 15, 10].map((v, i) => holding({ id: String(i + 1), value_cents: v * 100 }));
    const found = concentration(items)!;
    expect(found.top.map((h) => h.id)).toEqual(["2", "3", "5", "1", "6"]);
    expect(found.share).toBeCloseTo(0.95);
    expect(found.count).toBe(6);
    expect(concentration([holding({ value_cents: 0 })])).toBeNull();
  });

  it("places a buy on the first point of its day, and nowhere outside the series", () => {
    const days = ["2026-11-03", "2026-11-04", "2026-11-06"];
    expect(pointIndexOf(days, "2026-11-04")).toBe(1);
    expect(pointIndexOf(days, "2026-11-05")).toBe(2);
    expect(pointIndexOf(days, "2026-10-01")).toBeNull();
    expect(pointIndexOf(days, "2026-12-01")).toBeNull();
    expect(pointIndexOf(["2026-12-14T13:00:00.000Z", "2026-12-14T14:00:00.000Z"], "2026-12-14")).toBe(0);
  });

  it("leaves out a name that only repeats the code", () => {
    expect(realName({ name: "NVDC34", symbol: "NVDC34" })).toBeNull();
    expect(realName({ name: "Petrobras PN", symbol: "PETR4" })).toBe("Petrobras PN");
  });
});

describe("the Início of round 3", () => {
  it("never writes a signed zero", () => {
    expect(changeText(-0.00004)).toBe("0,00%");
    expect(changeText(0.00004)).toBe("0,00%");
    expect(changeText(-0.00005)).toBe("-0,01%");
    expect(changeText(0.5671)).toBe("+56,71%");
  });

  it("says the real period when the portfolio is younger than the range", () => {
    expect(periodWords("6m", "2026-12-14", "2026-12-15")).toBe("desde 14/12");
    expect(periodWords("1w", "2026-12-14", "2026-12-15")).toBe("desde 14/12");
    expect(periodWords("6m", "2026-06-15", "2026-12-15")).toBe("nos últimos 6 meses");
    expect(periodWords("1m", "2026-12-15", "2026-12-15")).toBe("hoje");
    expect(periodWords("1d", "2026-12-14", "2026-12-15")).toBe("no dia");
    expect(periodWords("6m", null, "2026-12-15")).toBe("nos últimos 6 meses");
  });

  it("counts the days the line covers", () => {
    const at = (day: string) => ({ at: day, value_cents: 1, cost_cents: 1, flow_cents: 0 });
    expect(periodDays({ points: [at("2026-12-14"), at("2026-12-15")] })).toBe(1);
    expect(periodDays({ points: [at("2026-12-01T10:00:00Z"), at("2026-12-15T18:00:00Z")] })).toBe(14);
    expect(periodDays({ points: [] })).toBe(0);
    // Two points draw no chart, and a week is the least for a comparison.
    expect(FEW_POINTS).toBeGreaterThan(2);
    expect(COMPARE_MIN_DAYS).toBe(7);
  });

  it("keeps the class palette off green and readable on both themes", () => {
    const channel = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    const luminance = (hex: string) => {
      const [r, g, b] = [0, 2, 4].map((i) => channel(parseInt(hex.slice(i, i + 2), 16) / 255));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const contrast = (a: string, b: string) => {
      const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
      return (x + 0.05) / (y + 0.05);
    };
    const colors = Object.values(CLASS_INFO).map((c) => c.color);
    expect(new Set(colors).size).toBe(colors.length);
    for (const color of colors) {
      // Light surface and dark surface of the theme.
      expect(contrast(color, "ffffff")).toBeGreaterThanOrEqual(3);
      expect(contrast(color, "141c34")).toBeGreaterThanOrEqual(3);
      const [r, g, b] = [0, 2, 4].map((i) => parseInt(color.slice(i, i + 2), 16));
      expect(g > r && g > b).toBe(false);
    }
    expect(CLASS_INFO.crypto.color).toBe("ec5f1f");
  });
});

describe("the motion of Início", () => {
  it("eases out from the start to the end, inside the agreed length", () => {
    expect(easeOut(0)).toBe(0);
    expect(easeOut(1)).toBe(1);
    // Most of the way is covered early, then it settles.
    expect(easeOut(0.5)).toBeGreaterThan(0.8);
    for (let t = 0.1; t <= 1; t += 0.1) expect(easeOut(t)).toBeGreaterThan(easeOut(t - 0.1));
    expect(MOTION_MS).toBeGreaterThanOrEqual(600);
    expect(MOTION_MS).toBeLessThanOrEqual(900);
  });
});
