import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, copyFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";

// Backups of a local database: whole copies in `backups/`, beside it, named after it (plannu-<date>.db for data/plannu.db,
// <user id>-<date>.db for data/users/<user id>.db). Turso keeps its own in the cloud.
// Node's own SQLite does the work: unlike libSQL, it lets go of a file as soon as it is closed, so Windows can rename it.

const KEEP_BACKUPS = 30;
const DAY = 24 * 60 * 60 * 1000;
const stemOf = (file: string) => basename(file).replace(/\.db$/i, "");
const nameRule = (file: string) => new RegExp(`^${stemOf(file).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}-(\\d{4})-(\\d{2})-(\\d{2})-(\\d{2})(\\d{2})(\\d{2})\\.db$`);

export const backupDir = (file: string) => join(/* turbopackIgnore: true */ dirname(resolve(/* turbopackIgnore: true */ file)), "backups");

const pad = (n: number) => String(n).padStart(2, "0");
const nameFor = (file: string, d: Date) => `${stemOf(file)}-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}.db`;

/** Backups of a database, oldest first. Files with other names are never touched. */
export function listBackups(file: string): string[] {
  const dir = backupDir(file);
  const name = nameRule(file);
  return existsSync(dir) ? readdirSync(dir).filter((f) => name.test(f)).sort().map((f) => join(/* turbopackIgnore: true */ dir, f)) : [];
}

function takenAt(file: string, backup: string): number {
  const [, y, m, d, h, min, s] = nameRule(file).exec(basename(backup))!.map(Number);
  return new Date(y, m - 1, d, h, min, s).getTime();
}

function withDatabase<T>(file: string, readOnly: boolean, work: (db: DatabaseSync) => T): T {
  if (!existsSync(file)) throw new Error(`Banco não encontrado: ${file}`);
  const db = new DatabaseSync(file, { readOnly });
  try {
    db.exec("PRAGMA busy_timeout = 5000");
    return work(db);
  } finally {
    db.close();
  }
}

/** Throws unless the file is a sound database of this app. Returns how many lançamentos it has. */
export function checkDatabase(file: string): number {
  return withDatabase(file, true, (db) => {
    const integrity = Object.values(db.prepare("PRAGMA integrity_check").get() ?? {})[0];
    if (integrity !== "ok") throw new Error(`Banco danificado: ${integrity}`);
    const broken = db.prepare("PRAGMA foreign_key_check").all().length;
    if (broken) throw new Error(`Banco com ${broken} vínculo(s) quebrado(s).`);
    return Number(db.prepare("SELECT count(*) AS n FROM transactions").get()?.n);
  });
}

/** Copies the database, checks the copy and only then drops the oldest ones. Safe while the app is in use. */
export function backupDatabase(file: string, now = new Date(), keep = KEEP_BACKUPS): string {
  const target = join(/* turbopackIgnore: true */ backupDir(file), nameFor(file, now));
  const partial = `${target}.partial`;
  mkdirSync(dirname(target), { recursive: true });
  rmSync(partial, { force: true });
  try {
    withDatabase(file, false, (db) => db.prepare("VACUUM INTO ?").run(partial));
    checkDatabase(partial);
    renameSync(partial, target);
  } catch (err) {
    rmSync(partial, { force: true });
    throw err;
  }
  for (const old of listBackups(file).slice(0, -keep)) rmSync(old);
  return target;
}

export function backupDue(file: string, now = new Date()): boolean {
  const last = listBackups(file).at(-1);
  return !last || now.getTime() - takenAt(file, last) >= DAY;
}

/** Removes every backup of a database (its owner deleted the account). Other files in the folder stay. */
export function deleteBackups(file: string) {
  for (const backup of listBackups(file)) rmSync(backup, { force: true });
}

/** Puts a backup in place of the database, which is kept as one more backup. The app must be stopped. */
export function restoreDatabase(backup: string, file: string): { previous: string | null; transactions: number } {
  const transactions = checkDatabase(backup);
  const previous = existsSync(file) ? backupDatabase(file, new Date(), Infinity) : null;
  const incoming = `${file}.restoring`;
  copyFileSync(backup, incoming);
  for (const suffix of ["", "-wal", "-shm"]) rmSync(file + suffix, { force: true });
  renameSync(incoming, file);
  return { previous, transactions };
}
