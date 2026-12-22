import { resolve } from "node:path";

// A database reference (users.db_ref): a remote URL (Turso) or a local file path, relative to the working directory or absolute.

export const isRemoteRef = (ref: string) => /^(libsql|https?|wss?):/i.test(ref);

/** Absolute path of a local reference; null for a remote one or ":memory:". */
export function localPathOf(ref: string): string | null {
  if (isRemoteRef(ref) || ref === ":memory:") return null;
  return resolve(/* turbopackIgnore: true */ process.cwd(), ref.startsWith("file:") ? ref.slice("file:".length) : ref);
}

/**
 * The database the app used before accounts existed, which the owner adopts as is: TURSO_DATABASE_URL, else PLANNU_DB,
 * else data/plannu.db.
 */
export function legacyRef(): string {
  return process.env.TURSO_DATABASE_URL?.trim() || process.env.PLANNU_DB?.trim() || "data/plannu.db";
}

/** OWNER_EMAIL, lower-cased; null when unset. */
export function ownerEmail(): string | null {
  return process.env.OWNER_EMAIL?.trim().toLowerCase() || null;
}

export const normalizeEmail = (email: string) => email.trim().toLowerCase();
