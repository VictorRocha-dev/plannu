import "server-only";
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
 * fetch against API_URL with the user's bearer token and JSON headers. Returns the parsed JSON (undefined on 204); any
 * non-2xx answer throws ApiError. `path` is relative to the API ("/v1/...") so the token never goes to another host.
 */
export async function apiFetch<T = unknown>(path: string, { json, headers, ...init }: ApiInit = {}): Promise<T> {
  if (!path.startsWith("/") || path.startsWith("//")) throw new Error("apiFetch expects a path starting with a single '/'.");
  const tokens = await currentTokens();
  if (!tokens?.accessToken || tokens.error) throw new ApiError(401, "Sessão expirada", "Entre de novo.");
  const merged = new Headers(headers);
  merged.set("Authorization", `Bearer ${tokens.accessToken}`);
  merged.set("Accept", "application/json, application/problem+json");
  if (json !== undefined) merged.set("Content-Type", "application/json");
  const response = await fetch(`${apiUrl()}${path}`, { ...init, headers: merged, body: json === undefined ? undefined : JSON.stringify(json), cache: "no-store" });
  if (!response.ok) throw await toApiError(response);
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}
