import "server-only";
import { revalidatePath } from "next/cache";
import type { ActionResult } from "../actions";
import { ApiError } from "../api-client";
import { requireUser, UnauthorizedError } from "../session";

// The frame of a server action that calls the Spring API: the user is checked first, then the answer is { ok, data } or
// { ok: false, error } with a message for the person. Rules and validation live in the API.

/** The API's message for the person: the first invalid field, or the problem's detail. */
export function apiErrorMessage(error: ApiError): string {
  const fields = error.extensions.errors;
  const first = Array.isArray(fields) ? (fields[0] as { message?: unknown } | undefined)?.message : undefined;
  return typeof first === "string" && first ? first : error.message;
}

async function guarded<T>(work: () => Promise<T>, failure: string): Promise<ActionResult<T>> {
  try {
    await requireUser();
    return { ok: true, data: await work() };
  } catch (error) {
    if (error instanceof UnauthorizedError) return { ok: false, error: error.message };
    if (error instanceof ApiError && error.status < 500) return { ok: false, error: apiErrorMessage(error) };
    console.error(error);
    return { ok: false, error: failure };
  }
}

/** Reads from the API (no revalidation). */
export const apiRead = <T>(work: () => Promise<T>, failure: string) => guarded(work, failure);

/** Changes data through the API, then refreshes the pages. */
export const apiWrite = <T>(work: () => Promise<T>, failure = "Não foi possível salvar. Tente de novo.") =>
  guarded(async () => {
    const data = await work();
    revalidatePath("/", "layout");
    return data;
  }, failure);
