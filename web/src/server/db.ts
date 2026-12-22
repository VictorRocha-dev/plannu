import "server-only";
import { existsSync } from "node:fs";
import { backupDatabase, backupDue } from "./backup";
import { getControl } from "./control/db";
import { currentAccount, requireUser } from "./session";
import { linkMarket, migrate, openClient, pendingMigrations, sql, type DB, type Q } from "./sql";
import { localPathOf } from "./tenancy/refs";

// Each user has a database of their own. A bounded set of clients stays open per process (least recently used goes first),
// and each database is migrated once per process, with a backup first when it is a local file that already had data.

const MAX_CLIENTS = 32;
/** An evicted client may still be finishing a query: it is closed a little later. */
const CLOSE_DELAY = 30_000;
const HOUR = 60 * 60 * 1000;

type Entry = { db: DB; ready: Promise<void> };
const g = globalThis as unknown as { plannuClients?: Map<string, Entry>; plannuMigrated?: Set<string>; plannuBackupCheck?: Map<string, number> };
const clients = (g.plannuClients ??= new Map());
const migrated = (g.plannuMigrated ??= new Set());
const backupChecked = (g.plannuBackupCheck ??= new Map());

let fixed: DB | null = null;

/** Scripts and tests: `getDb`/`getQ` answer this database everywhere in the process, with no session (null undoes it). */
export function useDatabase(db: DB | null) {
  fixed = db;
}

/** The signed-in user's database. Throws UnauthorizedError (session.ts) without one. */
export async function getDb(): Promise<DB> {
  const db = fixed;
  if (db) return db;
  await requireUser();
  const account = await currentAccount();
  return databaseFor(account.dbRef, account.dbToken);
}

export async function getQ(): Promise<Q> {
  return sql(await getDb());
}

/** The client of a database (users.db_ref), opened and migrated on first use in this process. */
export async function databaseFor(ref: string, token: string | null): Promise<DB> {
  let entry = clients.get(ref);
  if (entry) {
    // Most recently used last.
    clients.delete(ref);
    clients.set(ref, entry);
  } else {
    const file = localPathOf(ref);
    const isNew = !file || !existsSync(/* turbopackIgnore: true */ file);
    const db = openClient(file ?? ref, token ?? undefined);
    entry = { db, ready: prepare(db, ref, file, isNew) };
    clients.set(ref, entry);
    for (const [old, { db: client }] of clients) {
      if (clients.size <= MAX_CLIENTS) break;
      clients.delete(old);
      setTimeout(() => client.close(), CLOSE_DELAY).unref?.();
    }
  }
  try {
    await entry.ready;
  } catch (err) {
    if (clients.get(ref) === entry) clients.delete(ref);
    entry.db.close();
    throw err;
  }
  const file = localPathOf(ref);
  if (file) backupOnceADay(file);
  return entry.db;
}

/** Closes the client of a database that is about to be removed. */
export function closeDatabase(ref: string) {
  const entry = clients.get(ref);
  clients.delete(ref);
  migrated.delete(ref);
  entry?.db.close();
}

/** A failed copy is reported and never stops the app. Checked at most once an hour per database. */
function backupOnceADay(file: string) {
  const now = Date.now();
  if (now - (backupChecked.get(file) ?? 0) < HOUR) return;
  backupChecked.set(file, now);
  try {
    if (backupDue(file)) backupDatabase(file);
  } catch (err) {
    console.error("Backup failed", err);
  }
}

/** A schema change never runs over data that has no fresh copy. Market data goes to the shared control database. */
async function prepare(db: DB, ref: string, file: string | null, isNew: boolean) {
  linkMarket(db, sql(await getControl()));
  if (file) await db.execute("PRAGMA journal_mode = WAL");
  if (migrated.has(ref)) return;
  if (file && !isNew && (await pendingMigrations(db))) backupDatabase(file);
  await migrate(db);
  migrated.add(ref);
}
