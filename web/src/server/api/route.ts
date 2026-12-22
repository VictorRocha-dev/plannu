import "server-only";
import { ApiError } from "../api-client";
import { apiErrorMessage, isSubscriptionRequired, SUBSCRIPTION_REQUIRED_MESSAGE } from "./action";
import { TOO_MANY } from "../rate-limit";

/**
 * What a Route Handler answers when a call to the API fails. The statuses the handlers already had stay: 401 "Não
 * autenticado.", 404 with the handler's own message, 429 as the rate limit, any other 4xx with the API's message for the
 * person; the rest (an API that is down or broken) is logged and becomes `failed`.
 */
export function apiFailure(error: unknown, { notFound = "Não encontrado.", failed }: { notFound?: string; failed: { status: number; error: string } }): Response {
  if (error instanceof ApiError) {
    if (error.status === 401) return Response.json({ error: "Não autenticado." }, { status: 401 });
    // The screens already read the 403 of a read-only subscription as its message.
    if (isSubscriptionRequired(error)) return Response.json({ error: SUBSCRIPTION_REQUIRED_MESSAGE }, { status: 403 });
    if (error.status === 404) return Response.json({ error: notFound }, { status: 404 });
    if (error.status === 429) return Response.json({ error: TOO_MANY }, { status: 429, headers: { "Retry-After": "60" } });
    if (error.status < 500) return Response.json({ error: apiErrorMessage(error) }, { status: error.status });
  }
  console.error(error);
  return Response.json({ error: failed.error }, { status: failed.status });
}
