// The owner of the app, and the reference of the database that existed before the accounts (users.db_ref of the adopted owner).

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
