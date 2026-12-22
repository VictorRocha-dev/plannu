import "server-only";
import type { DB } from "../sql";
import { openControl } from "./connect";

// The control database of the process: one client, migrated once (survives dev reloads and warm serverless invocations).

const g = globalThis as unknown as { plannuControl?: Promise<DB> };

/** The control database (users, subscriptions, billing events, shared market data). */
export function getControl(): Promise<DB> {
  g.plannuControl ??= openControl().catch((err) => {
    g.plannuControl = undefined;
    throw err;
  });
  return g.plannuControl;
}
