import { ApiError } from "../api-client";

// Small helpers shared by the adapters: path pieces, query strings and the screens' flags and enums.

/** One path segment built from a value the browser sent: encoded, so it can never reach another endpoint. */
export const segment = (value: string) => encodeURIComponent(value);

type QueryValue = string | number | boolean | readonly string[] | null | undefined;

/** A query string with only the values that are set ("" when there are none). A list repeats its name: `ids=a&ids=b`. */
export function query(params: Record<string, QueryValue>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null) continue;
    if (typeof value === "object") for (const item of value) search.append(key, item);
    else search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : "";
}

/** The answer of a read whose 404 means "not created yet" (budget, reserve): null instead of an error. */
export async function orNull<T>(read: () => Promise<T>): Promise<T | null> {
  try {
    return await read();
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}

/** Lowercase enums of the screens' types, from the API's uppercase ones. */
export const lower = <T extends string>(value: string): T => value.toLowerCase() as T;

/** The 0/1 flags of the screens' types. */
export const flag = (value: boolean): 0 | 1 => (value ? 1 : 0);
