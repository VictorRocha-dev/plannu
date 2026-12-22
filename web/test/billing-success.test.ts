import { describe, expect, it } from "vitest";
import { CYCLES, nextBeat, STILL } from "@/components/brand/yel-scene-cycles";
import { POLL_LIMIT, successState as stateOf } from "@/features/billing/success";
import type { BillingOverview } from "@/server/api/billing";

const successState = (status: BillingOverview["status"], polls: number, more: Partial<BillingOverview> = {}) => stateOf({ status, access: "read_only", canCancel: true, pending: null, method: "pix", ...more }, polls);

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

  it("knows a renewal that is only charged when the paid days end", () => {
    expect(successState("canceled", 0, { access: "full", method: "credit_card" })).toBe("scheduled");
    // A Pix still has to be paid, and an account with nothing paid has nothing scheduled.
    expect(successState("canceled", 0, { access: "full" })).toBe("confirming");
    expect(successState("canceled", 0, { method: "credit_card" })).toBe("confirming");
  });
});

describe("Yel scene loops", () => {
  it("start from the still picture and end in a pause longer than the reaction before it", () => {
    for (const variant of ["success", "waiting", "error", "goodbye"] as const) {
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
  it("counts minutes and seconds, then hours, and says only the days when there is one or more", async () => {
    const { countdownOf, momentLabel } = await import("@/features/billing/countdown");
    expect(countdownOf(605)).toEqual({ text: "10:05", over: false, far: false });
    expect(countdownOf(-4)).toMatchObject({ text: "00:00", over: true });
    expect(countdownOf(3 * 3600 + 12 * 60 + 9)).toMatchObject({ text: "03:12:09", far: false });
    expect(countdownOf(86400)).toEqual({ text: "1 dia", over: false, far: true });
    expect(countdownOf(365 * 86400 + 500)).toMatchObject({ text: "365 dias", far: true });
    // Asaas gives the end of a Brasília day: the year is there, and the day is not the UTC one.
    expect(momentLabel("2027-12-23T02:59:59Z")).toBe("22/12/2027 às 23:59");
  });
});
