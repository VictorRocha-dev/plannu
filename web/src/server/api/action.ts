import "server-only";
import { revalidatePath } from "next/cache";
import { SUBSCRIPTION_REQUIRED_MESSAGE } from "@/features/billing/messages";
import { DEMO_READ_ONLY_CODE, DEMO_READ_ONLY_MESSAGE } from "@/features/demo/messages";
import { ApiError } from "../api-client";
import { requireUser, UnauthorizedError } from "../session";

/** What every server action answers: the data, or a message for the person. */
export type ActionResult<T = null> = { ok: true; data: T } | { ok: false; error: string };

// The frame of a server action that calls the Spring API: the user is checked first, then the answer is { ok, data } or
// { ok: false, error } with a message for the person. Rules and validation live in the API.

/** What the person reads when the subscription only allows reading. */
export { SUBSCRIPTION_REQUIRED_MESSAGE };

/** 402 demo_read_only: the live demo shows the app and saves nothing. */
export const isDemoReadOnly = (error: unknown): boolean => error instanceof ApiError && error.status === 402 && error.extensions.code === DEMO_READ_ONLY_CODE;

/** 402 subscription_required: the API refused a write because the subscription only allows reading (the demo has its own 402). */
export const isSubscriptionRequired = (error: unknown): boolean => error instanceof ApiError && error.status === 402 && !isDemoReadOnly(error);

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
    if (isDemoReadOnly(error)) return { ok: false, error: DEMO_READ_ONLY_MESSAGE };
    if (isSubscriptionRequired(error)) return { ok: false, error: SUBSCRIPTION_REQUIRED_MESSAGE };
    if (error instanceof ApiError && error.status < 500) return { ok: false, error: apiErrorMessage(error) };
    console.error(error);
    return { ok: false, error: failure };
  }
}

/** Reads from the API (no revalidation). */
export const apiRead = <T>(work: () => Promise<T>, failure: string) => guarded(work, failure);

/** Changes data through the API, then refreshes the pages. The API answers 402 when the subscription only allows reading. */
export const apiWrite = <T>(work: () => Promise<T>, failure = "Não foi possível salvar. Tente de novo.") =>
  guarded(async () => {
    const data = await work();
    revalidatePath("/", "layout");
    return data;
  }, failure);
