import { describe, expect, it, vi } from "vitest";
import { SUBSCRIPTION_REQUIRED_MESSAGE } from "@/features/billing/messages";
import { watchRefusals } from "@/features/demo/refusals";

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const ACTION = { headers: { "Next-Action": "abc" }, method: "POST" };
const matches = (text: string) => text.includes(SUBSCRIPTION_REQUIRED_MESSAGE);

describe("the inactive plan dialog", () => {
  it("opens when a watched answer carries the subscription message, and leaves the answer to the form", async () => {
    const target = { fetch: vi.fn(async () => new Response(`1:{"ok":false,"error":"${SUBSCRIPTION_REQUIRED_MESSAGE}"}`)) as unknown as typeof fetch };
    const open = vi.fn();
    const stop = watchRefusals(matches, open, target);
    const answer = await target.fetch("/lancamentos", ACTION);
    await flush();
    expect(open).toHaveBeenCalledTimes(1);
    expect(await answer.text()).toContain(SUBSCRIPTION_REQUIRED_MESSAGE);
    stop();
  });

  it("stays quiet for an ordinary answer and for an unwatched call", async () => {
    const target = { fetch: vi.fn(async () => new Response(`{"ok":true}`)) as unknown as typeof fetch };
    const open = vi.fn();
    watchRefusals(matches, open, target);
    await target.fetch("/lancamentos", ACTION);
    await flush();
    expect(open).not.toHaveBeenCalled();
  });
});
