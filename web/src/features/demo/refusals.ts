import { withBase } from "@/config/app-base";
import { DEMO_READ_ONLY_MESSAGE } from "./messages";

// The demo refuses every change in the API (402 demo_read_only) and each screen shows that as an error of its own, inline or
// in a toast. The person should see one friendly invitation instead, wherever they tried to save. Watching the answers of the
// two ways a screen changes data (a server action and a call to /api) covers every form without editing each one.

const headerOf = (input: RequestInfo | URL, init?: RequestInit, name = "next-action") => {
  const fromInit = init?.headers ? new Headers(init.headers).get(name) : null;
  return fromInit ?? (typeof Request !== "undefined" && input instanceof Request ? input.headers.get(name) : null);
};

const urlOf = (input: RequestInfo | URL) => (typeof input === "string" ? input : input instanceof URL ? input.pathname : input.url);

/** The calls that can carry a refusal: a server action (the Next-Action header) or a same-site /api route. */
export function isWatched(input: RequestInfo | URL, init?: RequestInit): boolean {
  if (headerOf(input, init)) return true;
  const url = urlOf(input);
  if (url.startsWith(withBase("/api/"))) return true;
  const origin = globalThis.location?.origin;
  return Boolean(origin) && url.startsWith(`${origin}${withBase("/api/")}`);
}

/**
 * A server action answers 200 even when it refuses (the refusal is its result), so the status says nothing. What does tell:
 * an action that changed something revalidates the pages and Next marks it (`x-action-revalidated`), and a refusal never does,
 * so the long answers of a real save are not read.
 */
function mayCarryRefusal(response: Response): boolean {
  const revalidated = response.headers.get("x-action-revalidated");
  return revalidated === null || revalidated === "[[],0,0]";
}

/** Whether an answer's text says the demo refused the change. */
export const isDemoRefusal = (text: string) => text.includes(DEMO_READ_ONLY_MESSAGE);

/**
 * Calls `onRefusal` whenever a watched answer says the demo refused a change. It wraps `fetch` and gives it back when stopped.
 * The answer itself is untouched (the screen still gets its error); only a copy is read.
 */
export function watchDemoRefusals(onRefusal: () => void, target: Pick<typeof globalThis, "fetch"> = globalThis): () => void {
  return watchRefusals(isDemoRefusal, onRefusal, target);
}

/** The same watch for any refusal: `isRefusal` reads the text of a watched answer (the inactive plan uses it too). */
export function watchRefusals(isRefusal: (text: string) => boolean, onRefusal: () => void, target: Pick<typeof globalThis, "fetch"> = globalThis): () => void {
  const original = target.fetch;
  const wrapped: typeof fetch = async (input, init) => {
    const response = await original.call(target, input, init);
    if (isWatched(input, init) && mayCarryRefusal(response)) {
      response
        .clone()
        .text()
        .then((text) => {
          if (isRefusal(text)) onRefusal();
        })
        .catch(() => undefined);
    }
    return response;
  };
  target.fetch = wrapped;
  return () => {
    if (target.fetch === wrapped) target.fetch = original;
  };
}
