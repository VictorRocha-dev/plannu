import { describe, expect, it, vi } from "vitest";
import { DEMO_READ_ONLY_MESSAGE } from "@/features/demo/messages";
import { isDemoRefusal, isWatched, watchDemoRefusals } from "@/features/demo/refusals";

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function setup(answer: () => Response) {
  const target = { fetch: vi.fn(async () => answer()) as unknown as typeof fetch };
  const refused = vi.fn();
  const stop = watchDemoRefusals(refused, target);
  return { target, refused, stop };
}

const ACTION = { headers: { "Next-Action": "abc" }, method: "POST" };

describe("which calls can carry a refusal", () => {
  it("watches server actions and the app's own /api routes, nothing else", () => {
    vi.stubGlobal("location", { origin: "https://plannu.example" });
    expect(isWatched("/lancamentos", ACTION)).toBe(true);
    expect(isWatched("/api/imports", { method: "POST" })).toBe(true);
    expect(isWatched("https://plannu.example/api/market/logo")).toBe(true);
    expect(isWatched(new URL("https://plannu.example/api/x"))).toBe(true);
    expect(isWatched(new Request("https://plannu.example/x", { headers: { "next-action": "1" } }))).toBe(true);
    expect(isWatched("/lancamentos")).toBe(false);
    expect(isWatched("https://fonts.example/api/css")).toBe(false);
    expect(isWatched("/contas", { headers: { Accept: "text/html" } })).toBe(false);
    vi.unstubAllGlobals();
    expect(isWatched("https://plannu.example/api/x")).toBe(false);
  });

  it("knows the message when it is inside an answer", () => {
    expect(isDemoRefusal(`1:{"ok":false,"error":"${DEMO_READ_ONLY_MESSAGE}"}`)).toBe(true);
    expect(isDemoRefusal('{"ok":true}')).toBe(false);
  });
});

describe("watchDemoRefusals", () => {
  it("tells when a server action answers with the demo's refusal and leaves the answer readable", async () => {
    const { target, refused } = setup(() => new Response(`0:{"a":"$@1"}\n1:{"ok":false,"error":"${DEMO_READ_ONLY_MESSAGE}"}`, { headers: { "content-type": "text/x-component" } }));

    const response = await target.fetch("/lancamentos", ACTION);
    await flush();

    expect(refused).toHaveBeenCalledTimes(1);
    expect(await response.text()).toContain(DEMO_READ_ONLY_MESSAGE);
  });

  it("tells for a refused /api call too, whatever its status", async () => {
    const { target, refused } = setup(() => Response.json({ error: DEMO_READ_ONLY_MESSAGE }, { status: 402 }));
    await target.fetch("/api/imports", { method: "POST" });
    await flush();
    expect(refused).toHaveBeenCalledTimes(1);
  });

  it("stays quiet for other answers, for calls it does not watch and for saves that revalidated the pages", async () => {
    const quiet = setup(() => new Response('1:{"ok":true,"data":null}'));
    await quiet.target.fetch("/x", ACTION);
    const other = setup(() => new Response(DEMO_READ_ONLY_MESSAGE));
    await other.target.fetch("/lancamentos");
    const saved = setup(() => new Response(DEMO_READ_ONLY_MESSAGE, { headers: { "x-action-revalidated": "[[],1,0]" } }));
    await saved.target.fetch("/x", ACTION);
    const notSaved = setup(() => new Response("ok", { headers: { "x-action-revalidated": "[[],0,0]" } }));
    await notSaved.target.fetch("/x", ACTION);
    await flush();

    expect(quiet.refused).not.toHaveBeenCalled();
    expect(other.refused).not.toHaveBeenCalled();
    expect(saved.refused).not.toHaveBeenCalled();
    expect(notSaved.refused).not.toHaveBeenCalled();
  });

  it("survives an answer whose body cannot be read", async () => {
    const { target, refused } = setup(() => {
      const response = new Response("x");
      response.clone = () => {
        throw new Error("no body");
      };
      return response;
    });
    await expect(target.fetch("/x", ACTION)).rejects.toThrow("no body");
    expect(refused).not.toHaveBeenCalled();
  });

  it("gives fetch back when stopped, and only if nobody wrapped it after", async () => {
    const target = { fetch: vi.fn() as unknown as typeof fetch };
    const original = target.fetch;
    const stop = watchDemoRefusals(() => undefined, target);
    expect(target.fetch).not.toBe(original);
    stop();
    expect(target.fetch).toBe(original);

    const stopFirst = watchDemoRefusals(() => undefined, target);
    const second = watchDemoRefusals(() => undefined, target);
    const wrappedBySecond = target.fetch;
    stopFirst();
    expect(target.fetch).toBe(wrappedBySecond);
    second();
  });
});
