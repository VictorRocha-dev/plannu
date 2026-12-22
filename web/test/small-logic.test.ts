import { afterEach, describe, expect, it, vi } from "vitest";
import { maskDate, parseTypedDate, toTyped } from "@/lib/date-text";
import { readStorage, writeStorage } from "@/lib/storage";
import { readThemeCookie, writeThemeCookie } from "@/lib/theme-cookie";
import { playFeedback, primeFeedback, SOUNDS_KEY } from "@/lib/feedback";
import { conqueredText, linkedAccounts, monthText, nextStepText, reserveStatus, shortMoney } from "@/features/reserve/status";
import { accountIdsOf, annualOf, applyPatch, buildAccount, createDraft, createSetup, currentOf, forecastOf, isComplete, isStepValid, monthYield, type Draft } from "@/features/reserve/wizard/draft";
import { changeTone, offline, priceDecimals, quantityInput, sellVerb } from "@/features/investments/text";
import { filterHoldings, openHoldings } from "@/features/investments/portfolio-view";
import type { Holding } from "@/server/api/investments";
import type { Reserve } from "@/server/api/reserve";
import type { Account } from "@/domain/types";

afterEach(() => vi.unstubAllGlobals());

describe("typed dates", () => {
  it("puts the bars in while typing and ignores what is not a digit", () => {
    expect([maskDate("2"), maskDate("251"), maskDate("25112026"), maskDate("25/11/2026999"), maskDate("ab")]).toEqual(["2", "25/1", "25/11/2026", "25/11/2026", ""]);
  });

  it("reads a real date and refuses one that does not exist", () => {
    expect(toTyped(parseTypedDate("29/02/2028"))).toBe("29/02/2028");
    expect(parseTypedDate("29/02/2027")).toBeNull();
    expect(parseTypedDate("31/04/2026")).toBeNull();
    expect(parseTypedDate("1/1/2026")).toBeNull();
    expect(toTyped(null)).toBe("");
    expect(toTyped(undefined)).toBe("");
  });
});

describe("what the browser may refuse", () => {
  it("keeps working when the storage throws", () => {
    vi.stubGlobal("window", { localStorage: { getItem: () => { throw new Error("denied"); }, setItem: () => { throw new Error("denied"); } } });
    expect(readStorage("k")).toBeNull();
    expect(() => writeStorage("k", "v")).not.toThrow();
  });

  it("reads and writes through the storage when it works", () => {
    const store = new Map<string, string>();
    vi.stubGlobal("window", { localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) } });
    writeStorage("k", "v");
    expect(readStorage("k")).toBe("v");
  });

  it("the theme cookie is written with the right flags on https only, and read back", () => {
    const doc = { cookie: "" };
    vi.stubGlobal("document", doc);
    vi.stubGlobal("window", { location: { protocol: "https:" } });
    writeThemeCookie("dark", ".plannu.example");
    expect(doc.cookie).toContain("plannu_theme=dark");
    expect(doc.cookie).toContain("Secure");
    expect(doc.cookie).toContain("Domain=.plannu.example");
    expect(readThemeCookie()).toBe("dark");
    vi.stubGlobal("window", { location: { protocol: "http:" } });
    writeThemeCookie("light");
    expect(doc.cookie).not.toContain("Secure");
  });

  it("without cookies there is no theme and no crash", () => {
    vi.stubGlobal("document", { get cookie(): string { throw new Error("blocked"); }, set cookie(_: string) { throw new Error("blocked"); } });
    vi.stubGlobal("window", { location: { protocol: "https:" } });
    expect(readThemeCookie()).toBeNull();
    expect(() => writeThemeCookie("dark")).not.toThrow();
  });
});

describe("sound and vibration", () => {
  it("vibrates and stays silent when the audio is not running", () => {
    const vibrate = vi.fn();
    vi.stubGlobal("window", { localStorage: { getItem: () => null } });
    vi.stubGlobal("navigator", { vibrate });
    primeFeedback();
    playFeedback("deposit");
    expect(vibrate).toHaveBeenCalledWith([0, 550, 18]);
  });

  it("does nothing at all when the person turned the sounds off", () => {
    const vibrate = vi.fn();
    vi.stubGlobal("window", { localStorage: { getItem: (k: string) => (k === SOUNDS_KEY ? "false" : null) } });
    vi.stubGlobal("navigator", { vibrate });
    playFeedback("created");
    expect(vibrate).not.toHaveBeenCalled();
  });

  it("plays the notes of the sound on a running audio context", () => {
    const starts: number[] = [];
    class FakeAudio {
      state = "running";
      currentTime = 1;
      destination = {};
      resume = async () => undefined;
      createOscillator = () => ({ frequency: { value: 0 }, connect: (n: unknown) => n, start: (t: number) => starts.push(t), stop: () => undefined });
      createGain = () => ({ gain: { setValueAtTime: () => undefined, exponentialRampToValueAtTime: () => undefined }, connect: (n: unknown) => n });
    }
    vi.stubGlobal("window", { localStorage: { getItem: () => null } });
    vi.stubGlobal("AudioContext", FakeAudio);
    vi.stubGlobal("navigator", {});
    primeFeedback();
    playFeedback("milestone");
    // Five notes, each with its overtone.
    expect(starts).toHaveLength(10);
    expect(Math.min(...starts)).toBeCloseTo(1.5);
  });

  describe("when the browser starts the sound late or not at all", () => {
    /** A fresh module, since the audio context is kept in it, and a context that runs only when `allow` is called. */
    const load = async () => {
      vi.resetModules();
      const starts: number[] = [];
      let allow = () => {};
      class SleepingAudio {
        state = "suspended";
        currentTime = 0;
        destination = {};
        onstatechange: (() => void) | null = null;
        waiting: (() => void)[] = [];
        constructor() {
          allow = () => {
            this.state = "running";
            this.onstatechange?.();
            this.waiting.splice(0).forEach((done) => done());
          };
        }
        resume = () => new Promise<void>((done) => this.waiting.push(done));
        createOscillator = () => ({ frequency: { value: 0 }, connect: (n: unknown) => n, start: (t: number) => starts.push(t), stop: () => undefined });
        createGain = () => ({ gain: { setValueAtTime: () => undefined, exponentialRampToValueAtTime: () => undefined }, connect: (n: unknown) => n });
      }
      vi.stubGlobal("window", { localStorage: { getItem: () => null } });
      vi.stubGlobal("AudioContext", SleepingAudio);
      const vibrate = vi.fn();
      vi.stubGlobal("navigator", { vibrate, userActivation: { hasBeenActive: false } });
      return { ...(await import("@/lib/feedback")), starts, vibrate, allow: () => allow() };
    };
    const settle = () => new Promise((done) => setTimeout(done, 0));

    it("waits for the context to run, then plays, and tells who listens", async () => {
      const { primeFeedback, playFeedback, soundReady, subscribeSound, starts, vibrate, allow } = await load();
      const heard = vi.fn();
      const leave = subscribeSound(heard);
      expect(soundReady()).toBe(false);
      primeFeedback();
      playFeedback("created");
      expect(starts).toHaveLength(0);
      allow();
      await settle();
      expect(starts).toHaveLength(10);
      expect(soundReady()).toBe(true);
      expect(heard).toHaveBeenCalledOnce();
      // Before the first touch a phone refuses to vibrate, and says so in the console.
      expect(vibrate).not.toHaveBeenCalled();
      leave();
      allow();
      expect(heard).toHaveBeenCalledOnce();
    });

    it("stays quiet when the click that allows it comes much later", async () => {
      const { primeFeedback, playFeedback, starts, allow } = await load();
      const now = vi.spyOn(Date, "now").mockReturnValue(1_000);
      primeFeedback();
      playFeedback("created");
      now.mockReturnValue(9_000);
      allow();
      await settle();
      now.mockRestore();
      expect(starts).toHaveLength(0);
    });
  });
});

const reserve = (current: number, over: Partial<Reserve["plan"]> = {}): Reserve => ({
  plan: { target_cents: 3_000_000, extra_cents: 0, account_ids: ["a1"], yield_kind: "cdi", cdi_share: 1, cdi_rate: 0.1, fixed_rate: 0, plan_mode: "monthly", monthly_cents: 100_000, target_month: null, milestones: null, celebrated_cents: 0, yield_since: "2026-12-01", ...over },
  current_cents: current,
  accounts: [],
  pending_yield_cents: 0,
});

describe("reserve status", () => {
  it("writes money short, only with cents when there are some", () => {
    expect(shortMoney(1_500_000)).toBe("R$ 15.000");
    expect(shortMoney(1_500_050)).toBe("R$ 15.000,50");
  });

  it("rounds the percent down so that 100 means complete, and waits for the celebration it has not shown", () => {
    const almost = reserveStatus(reserve(2_999_999));
    expect(almost.percent).toBe(99);
    expect(reserveStatus(reserve(3_000_000)).percent).toBe(100);
    const first = reserveStatus(reserve(600_000));
    expect(first.reached).toBeGreaterThan(0);
    expect(first.celebrating).toBe(first.reached);
    expect(reserveStatus(reserve(600_000), first.reached).celebrating).toBe(0);
    expect(reserveStatus(reserve(600_000, { celebrated_cents: first.reached })).celebrating).toBe(0);
  });

  it("says where the person is by what was done, for each stretch of the way", () => {
    const step = (share: number, cents: number, reached = 0) => nextStepText({ next: { cents, share }, reached }, 3_000_000);
    expect(step(0.1, 500_000)).toBe("Primeira etapa: R$ 5.000.");
    expect(step(0.1, 500_000, 100_000)).toBe("Próxima etapa: R$ 5.000.");
    expect(step(0.3, 500_000)).toBe("Você já está a caminho dos R$ 5.000.");
    expect(step(0.6, 500_000)).toBe("Você já passou da metade do caminho até os R$ 5.000.");
    expect(step(0.9, 500_000)).toBe("Os R$ 5.000 estão logo ali.");
    expect(step(0.1, 3_000_000)).toBe("Próxima etapa: a reserva completa.");
    expect(step(0.3, 3_000_000)).toBe("Você já está na última etapa.");
    expect(step(0.6, 3_000_000)).toBe("Você já passou da metade da última etapa.");
    expect(step(0.9, 3_000_000)).toBe("A reserva completa está logo ali.");
    expect(nextStepText({ next: null, reached: 3_000_000 }, 3_000_000)).toBe("Você chegou lá. Agora é só deixar render.");
  });

  it("names the conquest and the month", () => {
    expect(conqueredText(500_000, 3_000_000)).toBe("Etapa de R$ 5.000 conquistada!");
    expect(conqueredText(3_000_000, 3_000_000)).toBe("Reserva completa!");
    expect(monthText("2029-03")).toBe("março de 2029");
  });

  it("lists only the accounts linked to the reserve", () => {
    const accounts = [{ id: "a1" }, { id: "a2" }] as Account[];
    expect(linkedAccounts(reserve(0), accounts).map((a) => a.id)).toEqual(["a1"]);
  });
});

const TODAY = "2026-12-14";
const account = (id: string, balance: number) => ({ id, name: id, balance_cents: balance }) as Account;

describe("reserve wizard answers", () => {
  const accounts = [account("a1", 1_000_000), account("a2", 500_000)];
  const setup = createSetup(null, accounts);
  const draft = (patch: Partial<Draft>) => applyPatch(createDraft(null, [], TODAY), { targetMode: "value", target: 3_000_000, ...patch });

  it("counts the money of the linked accounts, the one outside and the opening balance of a new account", () => {
    expect(currentOf(draft({ place: "existing", accountIds: ["a1"] }), setup)).toBe(1_000_000);
    expect(currentOf(draft({ place: "outside", extra: 200_000, accountIds: ["a1"] }), setup)).toBe(200_000);
    expect(currentOf(draft({ place: "new", account: { ...createDraft(null, [], TODAY).account, balance: 50_000 } }), setup)).toBe(50_000);
    expect(accountIdsOf(draft({ place: "outside", accountIds: ["a1"] }), setup)).toEqual([]);
  });

  it("is complete only when what is saved reaches the target", () => {
    expect(isComplete(draft({ place: "existing", accountIds: ["a1", "a2"] }), setup)).toBe(false);
    expect(isComplete(draft({ target: 1_400_000, place: "existing", accountIds: ["a1", "a2"] }), setup)).toBe(true);
  });

  it("a new account is named by the person, trimmed, and starts with what they said", () => {
    const d = draft({ place: "new", account: { ...createDraft(null, [], TODAY).account, name: "  Reserva  ", balance: null } });
    expect(buildAccount(d)).toEqual({ name: "Reserva", institution: null, color: null, balance_cents: 0 });
  });

  it("forecasts nothing until the plan has an amount or a month, then says when it arrives", () => {
    expect(forecastOf(draft({ place: "existing", accountIds: ["a1"] }), setup, TODAY)).toBeNull();
    expect(forecastOf(draft({ planMode: "date", targetMonth: null }), setup, TODAY)).toBeNull();
    const plan = forecastOf(draft({ place: "existing", accountIds: ["a1"], monthly: 200_000 }), setup, TODAY);
    expect(plan?.monthly_cents).toBe(200_000);
    expect(plan?.months).toBeGreaterThan(0);
    expect(plan?.months).toBeLessThan(11);
  });

  it("yield is read from the answers, and a month of it is zero without money", () => {
    expect(annualOf(draft({}), setup)).toBeGreaterThan(0.1);
    expect(monthYield(0, 0.1)).toBe(0);
    expect(monthYield(1_000_000, 0.12)).toBeGreaterThan(8_000);
    expect(monthYield(1_000_000, 0.12)).toBeLessThan(10_000);
  });

  it("each step opens only when its question is answered", () => {
    const valid = (step: Parameters<typeof isStepValid>[0], d: Draft) => isStepValid(step, d, setup, TODAY);
    expect(valid("intro", createDraft(null, [], TODAY))).toBe(true);
    expect(valid("target", createDraft(null, [], TODAY))).toBe(false);
    expect(valid("target", draft({}))).toBe(true);
    expect(valid("place", draft({ place: "existing", accountIds: [] }))).toBe(false);
    expect(valid("place", draft({ place: "existing", accountIds: ["a1"] }))).toBe(true);
    expect(valid("place", draft({ place: "outside" }))).toBe(true);
    expect(valid("place", draft({ place: "new", account: { ...createDraft(null, [], TODAY).account, name: " " } }))).toBe(false);
    expect(valid("yield", draft({ yieldKind: "cdi", share: null }))).toBe(false);
    expect(valid("yield", draft({ yieldKind: "fixed", fixedRate: null }))).toBe(false);
    expect(valid("yield", draft({ yieldKind: "fixed", fixedRate: 0.1 }))).toBe(true);
    expect(valid("plan", draft({ monthly: null }))).toBe(false);
    expect(valid("plan", draft({ monthly: 100_000 }))).toBe(true);
    expect(valid("plan", draft({ planMode: "date", targetMonth: "2026-12" }))).toBe(false);
    expect(valid("plan", draft({ planMode: "date", targetMonth: "2027-06" }))).toBe(true);
    expect(valid("review", draft({ place: "outside" }))).toBe(true);
    expect(valid("review", createDraft(null, [], TODAY))).toBe(false);
  });
});

const holding = (over: Partial<Holding>): Holding => ({
  id: "h", account_id: null, account_name: "Corretora", class: "stock", name: "Empresa", symbol: "EMPR3", product: null, terms: null, quantity: 10, average_price: 10, price: 12, previous_price: 11, price_state: "live" as never, price_at: null,
  cost_cents: 10_000, value_cents: 12_000, result_cents: 2_000, day_cents: 1_000, day_ratio: 0.09, sector: null, realized_cents: 0, dividends_cents: 0, closed: false, valued_on: null, moves: [], ...over,
});

describe("investments list", () => {
  const list = [
    holding({ id: "big", symbol: "AAAA3", name: "Alfa", value_cents: 50_000, cost_cents: 40_000, result_cents: 10_000, day_ratio: 0.01 }),
    holding({ id: "small", symbol: "ZZZZ3", name: "Zeta", value_cents: 5_000, cost_cents: 10_000, result_cents: -5_000, day_ratio: -0.02 }),
    holding({ id: "mid", class: "fixed", symbol: null, name: "CDB do Banco", value_cents: 20_000, cost_cents: 19_000, result_cents: 1_000, day_ratio: null, account_name: "Banco" }),
  ];
  const ids = (sort: Parameters<typeof filterHoldings>[1]["sort"]) => filterHoldings(list, { text: "", assetClass: null, sector: null, sort }).map((h) => h.id);

  it("sorts the way the label says", () => {
    expect(ids("value")).toEqual(["big", "mid", "small"]);
    expect(ids("smallest")).toEqual(["small", "mid", "big"]);
    expect(ids("best")).toEqual(["big", "mid", "small"]);
    expect(ids("worst")).toEqual(["small", "mid", "big"]);
    expect(ids("day")).toEqual(["big", "small", "mid"]);
    expect(ids("name")).toEqual(["big", "mid", "small"]);
  });

  it("finds by code, name or account without caring for accents or case, and by class", () => {
    const find = (text: string, assetClass: Holding["class"] | null = null) => filterHoldings(list, { text, assetClass, sector: null, sort: "value" }).map((h) => h.id);
    expect(find("zzzz")).toEqual(["small"]);
    expect(find("BANCO")).toEqual(["mid"]);
    expect(find("", "fixed")).toEqual(["mid"]);
  });

  it("leaves out what was sold when only the open ones are wanted", () => {
    expect(openHoldings({ holdings: [holding({ id: "a" }), holding({ id: "b", closed: true })] }).map((h) => h.id)).toEqual(["a"]);
  });

  it("small words of the screen", () => {
    expect(sellVerb("stock")).toBe("Vender");
    expect(sellVerb("fixed")).toBe("Resgatar");
    expect(quantityInput(1.5)).toBe("1,5");
    expect(quantityInput(null)).toBe("");
    expect(priceDecimals("crypto")).toBe(8);
    expect(priceDecimals("stock")).toBe(2);
    expect([changeTone(null), changeTone(0), changeTone(0.1), changeTone(-0.1)]).toEqual(["text-ink-muted", "text-ink-muted", "text-gain", "text-danger"]);
    expect(offline()).toEqual({ ok: false, error: "Não foi possível salvar. Confira a conexão e tente de novo." });
  });
});
