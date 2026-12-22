import "server-only";
import { allow, clientAddress, TOO_MANY, type LimitKind } from "./rate-limit";
import { DEMO_USER_ID } from "./demo";
import { requireUser, UnauthorizedError, type SessionUser } from "./session";

/**
 * The check of every Route Handler: the user (requireUser; `allowDeleting` for the downloads an account waiting for deletion may still make) and, for the expensive ones, the rate limit per user and address.
 * Answers the response to send back when the request may not go on, else the user. The demo user is shared by every visitor, so only the address counts for it.
 */
export async function authorize(request: Request, limit?: LimitKind, options: { allowDeleting?: boolean } = {}): Promise<{ user: SessionUser; denied?: undefined } | { user?: undefined; denied: Response }> {
  let user: SessionUser;
  try {
    user = await requireUser(options);
  } catch (err) {
    if (err instanceof UnauthorizedError) return { denied: Response.json({ error: "Não autenticado." }, { status: 401 }) };
    throw err;
  }
  if (limit && !allow(limit, [user.userId === DEMO_USER_ID ? null : user.userId, clientAddress(request.headers)])) return { denied: Response.json({ error: TOO_MANY }, { status: 429, headers: { "Retry-After": "60" } }) };
  return { user };
}
