import { randomUUID } from "node:crypto";
import { migrate, openClient, sql, type DB } from "../sql";
import type { DatabasePlatform } from "./platform";
import { isRemoteRef, legacyRef, localPathOf, normalizeEmail, ownerEmail } from "./refs";

// Accounts in the control database, as plain functions over its client (testable with an in-memory one and a fake platform).

export const TRIAL_DAYS = 7;

type UserStatus = "active" | "deleted";

export type UserRow = {
  id: string;
  email: string;
  name: string | null;
  image: string | null;
  created_at: string;
  last_seen_at: string | null;
  status: UserStatus;
  db_ref: string;
  terms_accepted_at: string | null;
  terms_version: string | null;
};

export type Profile = { email: string; name?: string | null; image?: string | null };

/** Prepares a new database: migrations and the seed of migration 0. Injected in tests. */
export type PrepareDatabase = (ref: string, authToken: string | null) => Promise<void>;

export class OwnerProtectedError extends Error {
  constructor() {
    super("A conta do dono não pode ser excluída.");
  }
}

const iso = (d: Date) => d.toISOString();
const addDays = (d: Date, days: number) => new Date(d.getTime() + days * 86_400_000);

export async function findUserById(control: DB, id: string): Promise<UserRow | undefined> {
  return sql(control).get<UserRow>("SELECT * FROM users WHERE id = ?", [id]);
}

export async function findUserByEmail(control: DB, email: string): Promise<UserRow | undefined> {
  return sql(control).get<UserRow>("SELECT * FROM users WHERE email = ?", [normalizeEmail(email)]);
}

/** Token of a user database on Turso: the stored one, or the app's own token for the database it used before accounts. */
export async function databaseToken(control: DB, user: Pick<UserRow, "id" | "db_ref">): Promise<string | null> {
  if (!isRemoteRef(user.db_ref)) return null;
  const row = await sql(control).get<{ auth_token: string }>("SELECT auth_token FROM user_db_tokens WHERE user_id = ?", [user.id]);
  if (row) return row.auth_token;
  return user.db_ref === process.env.TURSO_DATABASE_URL?.trim() ? (process.env.TURSO_AUTH_TOKEN ?? null) : null;
}

/** The owner's account is never deleted: it is OWNER_EMAIL, or the one holding the database from before accounts. */
export const isOwnerAccount = (user: Pick<UserRow, "email" | "db_ref">) => user.email === ownerEmail() || user.db_ref === legacyRef();

/** Opens a new database, migrates it (with the same seed a fresh database always got) and lets it go. */
const prepareDatabase: PrepareDatabase = async (ref, authToken) => {
  const db = openClient(localPathOf(ref) ?? ref, authToken ?? undefined);
  try {
    await migrate(db);
  } finally {
    db.close();
  }
};

/**
 * First sign-in of an e-mail: the user, a 7-day trial and an empty database of their own. Safe to repeat: an active user is
 * answered as is (a missing subscription is added back). A deleted user signing up again gets a new database and must
 * accept the terms again; the subscription row is kept, so a trial is not given twice.
 */
export async function provisionUser(control: DB, platform: DatabasePlatform, profile: Profile, options: { now?: Date; prepare?: PrepareDatabase } = {}): Promise<UserRow> {
  const now = options.now ?? new Date();
  const prepare = options.prepare ?? prepareDatabase;
  const email = normalizeEmail(profile.email);
  if (!email) throw new Error("E-mail obrigatório.");
  const q = sql(control);
  const trial = [now, iso(addDays(now, TRIAL_DAYS)), iso(now)];
  const addSubscription = (id: string) =>
    q.run("INSERT INTO subscriptions (user_id, status, trial_ends_at, updated_at) VALUES (?, 'trialing', ?, ?) ON CONFLICT (user_id) DO NOTHING", [id, trial[1], trial[2]]);

  const existing = await findUserByEmail(control, email);
  if (existing?.status === "active") {
    await addSubscription(existing.id);
    return existing;
  }

  const id = existing?.id ?? randomUUID();
  const created = await platform.create(id);
  await prepare(created.ref, created.authToken);
  const name = profile.name?.trim().slice(0, 120) || null;
  const image = profile.image?.trim().slice(0, 2000) || null;

  if (existing) {
    await control.batch(
      [
        { sql: "UPDATE users SET status = 'active', db_ref = ?, name = coalesce(?, name), image = ?, terms_accepted_at = NULL, terms_version = NULL WHERE id = ?", args: [created.ref, name, image, id] },
        { sql: "INSERT INTO subscriptions (user_id, status, trial_ends_at, updated_at) VALUES (?, 'trialing', ?, ?) ON CONFLICT (user_id) DO NOTHING", args: [id, trial[1], trial[2]] },
      ],
      "write",
    );
  } else {
    await q.run("INSERT INTO users (id, email, name, image, created_at, status, db_ref) VALUES (?, ?, ?, ?, ?, 'active', ?) ON CONFLICT (email) DO NOTHING", [id, email, name, image, iso(now), created.ref]);
    const winner = await findUserByEmail(control, email);
    if (winner && winner.id !== id) {
      // Another request created this user first: drop the database made here and answer theirs.
      await platform.destroy(id, created.ref).catch((err) => console.error("Orphan database not removed", err));
      return provisionUser(control, platform, profile, options);
    }
    await addSubscription(id);
  }
  if (created.authToken) {
    await q.run("INSERT INTO user_db_tokens (user_id, auth_token, created_at) VALUES (?, ?, ?) ON CONFLICT (user_id) DO UPDATE SET auth_token = excluded.auth_token, created_at = excluded.created_at", [id, created.authToken, iso(now)]);
  }
  return (await findUserById(control, id))!;
}

/**
 * The owner adopts the database the app used before accounts, as it is: nothing is copied or changed in it. His
 * subscription is 'comp'. Safe to repeat; refuses when his account already points to another database.
 */
export async function adoptOwner(control: DB, input: { email: string; ref: string; authToken?: string | null; now?: Date }): Promise<{ user: UserRow; created: boolean }> {
  const now = iso(input.now ?? new Date());
  const email = normalizeEmail(input.email);
  if (!email) throw new Error("OWNER_EMAIL não está configurado.");
  const existing = await findUserByEmail(control, email);
  if (existing && existing.db_ref !== input.ref) throw new Error(`A conta de ${email} já aponta para outro banco (${existing.db_ref}).`);
  if (existing && existing.status !== "active") throw new Error(`A conta de ${email} está excluída.`);
  const id = existing?.id ?? randomUUID();
  await control.batch(
    [
      ...(existing ? [] : [{ sql: "INSERT INTO users (id, email, created_at, status, db_ref) VALUES (?, ?, ?, 'active', ?)", args: [id, email, now, input.ref] }]),
      { sql: "INSERT INTO subscriptions (user_id, status, updated_at) VALUES (?, 'comp', ?) ON CONFLICT (user_id) DO UPDATE SET status = 'comp', updated_at = excluded.updated_at WHERE status <> 'comp'", args: [id, now] },
      ...(input.authToken && isRemoteRef(input.ref)
        ? [{ sql: "INSERT INTO user_db_tokens (user_id, auth_token, created_at) VALUES (?, ?, ?) ON CONFLICT (user_id) DO UPDATE SET auth_token = excluded.auth_token", args: [id, input.authToken, now] }]
        : []),
    ],
    "write",
  );
  return { user: (await findUserById(control, id))!, created: !existing };
}

/**
 * Removes the database of a user for good (account deletion, or the cleanup of a trial that ended). Refused for the owner.
 * The user row is left as it is: mark it deleted first, or the next sign-in opens an empty database in its place.
 */
async function removeUserDatabase(control: DB, platform: DatabasePlatform, userId: string): Promise<void> {
  const user = await findUserById(control, userId);
  if (!user) throw new Error("Conta não encontrada.");
  if (isOwnerAccount(user)) throw new OwnerProtectedError();
  await platform.destroy(user.id, user.db_ref);
  await sql(control).run("DELETE FROM user_db_tokens WHERE user_id = ?", [user.id]);
}

/**
 * "Excluir minha conta": the account stops working at once (status 'deleted', name and photo erased), then its database
 * and backups are removed. The e-mail stays, so the same person does not get a second trial. Refused for the owner.
 */
export async function deleteAccount(control: DB, platform: DatabasePlatform, userId: string, now = new Date()): Promise<void> {
  const user = await findUserById(control, userId);
  if (!user || user.status !== "active") throw new Error("Conta não encontrada.");
  if (isOwnerAccount(user)) throw new OwnerProtectedError();
  await sql(control).run("UPDATE users SET status = 'deleted', name = NULL, image = NULL, last_seen_at = ? WHERE id = ?", [iso(now), user.id]);
  await removeUserDatabase(control, platform, user.id);
}

/** "Criar conta": the name and the acceptance of the current terms. */
export async function acceptTerms(control: DB, userId: string, input: { name: string; version: string; now?: Date }): Promise<void> {
  await sql(control).run("UPDATE users SET name = ?, terms_accepted_at = ?, terms_version = ? WHERE id = ? AND status = 'active'", [input.name, iso(input.now ?? new Date()), input.version, userId]);
}

export async function renameUser(control: DB, userId: string, name: string): Promise<void> {
  await sql(control).run("UPDATE users SET name = ? WHERE id = ? AND status = 'active'", [name, userId]);
}

/** On each sign-in: when it happened, and the provider's photo when there is one. */
export async function touchSignIn(control: DB, userId: string, image: string | null | undefined, now = new Date()): Promise<void> {
  await sql(control).run("UPDATE users SET last_seen_at = ?, image = coalesce(?, image) WHERE id = ?", [iso(now), image?.slice(0, 2000) || null, userId]);
}
