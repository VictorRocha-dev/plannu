import { randomUUID } from "node:crypto";
import { sql, type DB } from "../sql";
import { legacyRef, normalizeEmail, ownerEmail } from "./refs";

// Accounts in the control database, as plain functions over its client (testable with an in-memory one). The user's data lives in the API; `db_ref` only marks the owner's old database.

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

/** The owner's account is never deleted: it is OWNER_EMAIL, or the one holding the database from before accounts. */
export const isOwnerAccount = (user: Pick<UserRow, "email" | "db_ref">) => user.email === ownerEmail() || user.db_ref === legacyRef();

/**
 * First sign-in of an e-mail: the user and a 7-day trial. Safe to repeat: an active user is answered as is (a missing
 * subscription is added back). A deleted user signing up again must accept the terms again; the subscription row is kept, so a trial is not given twice.
 */
export async function provisionUser(control: DB, profile: Profile, options: { now?: Date } = {}): Promise<UserRow> {
  const now = options.now ?? new Date();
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
  const name = profile.name?.trim().slice(0, 120) || null;
  const image = profile.image?.trim().slice(0, 2000) || null;

  if (existing) {
    await control.batch(
      [
        { sql: "UPDATE users SET status = 'active', db_ref = '', name = coalesce(?, name), image = ?, terms_accepted_at = NULL, terms_version = NULL WHERE id = ?", args: [name, image, id] },
        { sql: "INSERT INTO subscriptions (user_id, status, trial_ends_at, updated_at) VALUES (?, 'trialing', ?, ?) ON CONFLICT (user_id) DO NOTHING", args: [id, trial[1], trial[2]] },
      ],
      "write",
    );
  } else {
    await q.run("INSERT INTO users (id, email, name, image, created_at, status, db_ref) VALUES (?, ?, ?, ?, ?, 'active', '') ON CONFLICT (email) DO NOTHING", [id, email, name, image, iso(now)]);
    const winner = await findUserByEmail(control, email);
    // Another request created this user first: answer theirs.
    if (winner && winner.id !== id) return provisionUser(control, profile, options);
    await addSubscription(id);
  }
  return (await findUserById(control, id))!;
}

/**
 * The owner adopts the database the app used before accounts, as it is: nothing is copied or changed in it. His
 * subscription is 'comp'. Safe to repeat; refuses when his account already points to another database.
 */
export async function adoptOwner(control: DB, input: { email: string; ref: string; now?: Date }): Promise<{ user: UserRow; created: boolean }> {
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
    ],
    "write",
  );
  return { user: (await findUserById(control, id))!, created: !existing };
}

/**
 * "Excluir minha conta": the account stops working at once (status 'deleted', name and photo erased). The e-mail stays, so
 * the same person does not get a second trial. Refused for the owner.
 */
export async function deleteAccount(control: DB, userId: string, now = new Date()): Promise<void> {
  const user = await findUserById(control, userId);
  if (!user || user.status !== "active") throw new Error("Conta não encontrada.");
  if (isOwnerAccount(user)) throw new OwnerProtectedError();
  await sql(control).run("UPDATE users SET status = 'deleted', name = NULL, image = NULL, last_seen_at = ? WHERE id = ?", [iso(now), user.id]);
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
