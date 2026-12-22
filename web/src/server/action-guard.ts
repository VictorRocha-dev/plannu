import "server-only";
import { revalidatePath } from "next/cache";
import type { ActionResult } from "./actions";
import { requireWritable, subscriptionErrorMessage } from "./billing/access";
import { getDb, getQ } from "./db";
import { InputError } from "./mutations";
import { requireUser, UnauthorizedError } from "./session";
import { tx, type Q } from "./sql";

// The frame of every server action: the user is checked first, the work runs, and the answer is { ok, data } or
// { ok: false, error } with a message for the person (never a stack). Not a "use server" file: nothing here is an action.

type ErrorClass = abstract new (...args: never[]) => Error;

export async function guarded<T>(work: () => Promise<T>, failure: string, shown: ErrorClass[] = []): Promise<ActionResult<T>> {
  try {
    await requireUser();
    return { ok: true, data: await work() };
  } catch (err) {
    if (err instanceof UnauthorizedError) return { ok: false, error: err.message };
    const subscription = subscriptionErrorMessage(err);
    if (subscription) return { ok: false, error: subscription };
    if (err instanceof InputError || shown.some((type) => err instanceof type)) return { ok: false, error: (err as Error).message };
    console.error(err);
    return { ok: false, error: failure };
  }
}

/** Reads the user's database (no revalidation). */
export const readAction = <T>(fn: (q: Q) => Promise<T>, failure: string, shown?: ErrorClass[]) => guarded(async () => fn(await getQ()), failure, shown);

/** Changes data without a transaction of its own; refused when the subscription only allows reading. */
export const changeAction = <T>(fn: (q: Q) => Promise<T>, failure: string, shown?: ErrorClass[]) =>
  guarded(async () => {
    await requireWritable();
    return fn(await getQ());
  }, failure, shown);

/** Writes in one transaction of the user's database, then refreshes the pages. Refused when the subscription only allows reading. */
export const writeAction = <T>(fn: (q: Q) => Promise<T>, failure = "Não foi possível salvar. Tente de novo.", shown?: ErrorClass[]) =>
  guarded(async () => {
    await requireWritable();
    const data = await tx(await getDb(), fn);
    revalidatePath("/", "layout");
    return data;
  }, failure, shown);
