import { describe, expect, it } from "vitest";
import { CYCLES, nextBeat, STILL } from "@/components/brand/yel-scene-cycles";
import { POLL_LIMIT, successState } from "@/features/billing/success";

describe("payment success screen", () => {
  it("celebrates only when the subscription is really active", () => {
    expect(successState("active", 0)).toBe("active");
    expect(successState("active", POLL_LIMIT + 5)).toBe("active");
    for (const status of ["none", "past_due", "canceled", "expired", "comp"] as const) expect(successState(status, 0), status).toBe("confirming");
  });

  it("keeps asking while the payment is confirmed, then admits it is taking long", () => {
    expect(successState("none", POLL_LIMIT - 1)).toBe("confirming");
    expect(successState("none", POLL_LIMIT)).toBe("late");
  });

});

describe("Yel scene loops", () => {
  it("start from the still picture and end in a pause longer than the reaction before it", () => {
    for (const variant of ["success", "waiting", "error"] as const) {
      const beats = CYCLES[variant];
      expect(beats[0].pose, variant).toBe(STILL[variant]);
      expect(beats.at(-1)?.pose, variant).toBe("idle");
      expect(beats.every((beat) => beat.ms >= 1800), variant).toBe(true);
    }
  });

  it("wraps around to the first beat", () => {
    expect(nextBeat("success", 0)).toBe(1);
    expect(nextBeat("success", CYCLES.success.length - 1)).toBe(0);
  });
});

describe("Pix time left", () => {
  it("counts minutes and seconds, and names the day when it lasts a day or more", async () => {
    const { countdownOf } = await import("@/features/billing/countdown");
    expect(countdownOf(605, "2026-12-22T15:00:00Z")).toEqual({ text: "10:05", over: false, far: false });
    expect(countdownOf(-4, "2026-12-22T15:00:00Z")).toMatchObject({ text: "00:00", over: true });
    const far = countdownOf(526770 * 60, "2027-12-23T12:00:00Z");
    expect(far.far).toBe(true);
    expect(far.text).toMatch(/dezembro/);
  });
});
