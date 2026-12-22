import "server-only";
import { cache } from "react";
import { headers as requestHeaders } from "next/headers";
import { clientAddress } from "./rate-limit";
import { currentTokens } from "./session-token";

// Calls to the Spring API from server code (actions, Route Handlers, pages), as the signed-in user: the access token comes
// from the session cookie, never from the browser.

const DEFAULT_API_URL = "http://localhost:8080";

/** An RFC 9457 problem+json answer (or, without one, just the status). */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly title: string,
    readonly detail?: string,
    readonly type?: string,
    /** Extension members of the problem (field errors, codes...). */
    readonly extensions: Record<string, unknown> = {},
  ) {
    super(detail ?? title);
    this.name = "ApiError";
  }
}

export type ApiInit = Omit<RequestInit, "body"> & { json?: unknown };

const apiUrl = () => (process.env.API_URL?.trim() || DEFAULT_API_URL).replace(/\/+$/, "");

async function toApiError(response: Response): Promise<ApiError> {
  const isProblem = (response.headers.get("content-type") ?? "").includes("json");
  const body = isProblem ? ((await response.json().catch(() => null)) as Record<string, unknown> | null) : null;
  if (!body || typeof body !== "object") return new ApiError(response.status, response.statusText || "Erro na API");
  const { type, title, status, detail, ...extensions } = body;
  delete extensions.instance;
  return new ApiError(typeof status === "number" ? status : response.status, typeof title === "string" ? title : response.statusText || "Erro na API", typeof detail === "string" ? detail : undefined, typeof type === "string" ? type : undefined, extensions);
}

/**
 * Tells the API who is really on the other side, for the payment calls (Asaas asks for the buyer's address, and card attempts
 * are limited by it). The API believes the address only with the shared secret (PLANNU_BFF_SECRET), which never leaves the
 * server: a browser holding its own token cannot send it.
 */
async function forwardClientAddress(path: string, merged: Headers): Promise<void> {
  const secret = process.env.PLANNU_BFF_SECRET?.trim();
  if (!secret || !path.startsWith("/billing/")) return;
  try {
    const address = clientAddress(await requestHeaders());
    if (address) {
      merged.set("X-Plannu-Client-IP", address);
      merged.set("X-Plannu-Bff-Proof", secret);
    }
  } catch {
    // Outside a request (a script, a build): nothing to forward.
  }
}

async function request<T>(path: string, { json, headers, ...init }: ApiInit = {}): Promise<T> {
  if (!path.startsWith("/") || path.startsWith("//")) throw new Error("apiFetch expects a path starting with a single '/'.");
  const tokens = await currentTokens();
  if (!tokens?.accessToken || tokens.error) throw new ApiError(401, "Sessão expirada", "Entre de novo.");
  const merged = new Headers(headers);
  merged.set("Authorization", `Bearer ${tokens.accessToken}`);
  merged.set("Accept", "application/json, application/problem+json");
  if (json !== undefined) merged.set("Content-Type", "application/json");
  await forwardClientAddress(path, merged);
  const response = await fetch(`${apiUrl()}${path}`, { ...init, headers: merged, body: json === undefined ? undefined : JSON.stringify(json), cache: "no-store" });
  if (!response.ok) throw await toApiError(response);
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

// A plain GET is asked once per request (React cache): the layout and the page, or two widgets, may want the same list.
const readOnce = cache((path: string) => request<unknown>(path));

/**
 * fetch against API_URL with the user's bearer token and JSON headers. Returns the parsed JSON (undefined on 204); any
 * non-2xx answer throws ApiError. `path` is relative to the API ("/v1/...") so the token never goes to another host.
 * The same GET twice in one request is one call to the API.
 */
export async function apiFetch<T = unknown>(path: string, init: ApiInit = {}): Promise<T> {
  const plainRead = (init.method === undefined || init.method === "GET") && init.json === undefined && init.headers === undefined;
  return plainRead ? ((await readOnce(path)) as T) : request<T>(path, init);
}

export type RawInit = {
  method: "GET" | "POST";
  /** The bytes of a file, or a stream of them (then `contentLength` should say how long it is). */
  body?: Uint8Array | ReadableStream<Uint8Array>;
  headers?: Record<string, string>;
  contentLength?: number;
  /** What the call accepts back; JSON by default. */
  accept?: string;
};

/**
 * fetch against API_URL with the user's bearer token and a raw body (a file), under the same rules as apiFetch: `path` is
 * relative to the API, so the token never goes to another host; any non-2xx answer throws ApiError. Answers the Response,
 * unread, so a caller can stream a download.
 */
export async function apiRawFetch(path: string, { method, body, headers, contentLength, accept }: RawInit): Promise<Response> {
  if (!path.startsWith("/") || path.startsWith("//")) throw new Error("apiRawFetch expects a path starting with a single '/'.");
  const tokens = await currentTokens();
  if (!tokens?.accessToken || tokens.error) throw new ApiError(401, "Sessão expirada", "Entre de novo.");
  const merged = new Headers(headers);
  merged.set("Authorization", `Bearer ${tokens.accessToken}`);
  merged.set("Accept", accept ?? "application/json, application/problem+json");
  if (body !== undefined) merged.set("Content-Type", "application/octet-stream");
  if (contentLength !== undefined) merged.set("Content-Length", String(contentLength));
  const init: RequestInit & { duplex?: "half" } = { method, headers: merged, body: body as BodyInit | undefined, cache: "no-store" };
  // A stream body goes out as it arrives; Node requires the half-duplex flag for it.
  if (body instanceof ReadableStream) init.duplex = "half";
  const response = await fetch(`${apiUrl()}${path}`, init);
  if (!response.ok) throw await toApiError(response);
  return response;
}
