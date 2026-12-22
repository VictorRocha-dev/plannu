import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { migrate, openClient, type DB } from "../sql";
import { CONTROL_MIGRATIONS } from "./schema";

// Where the control database is, and opening it. No Next imports: the tenancy scripts use this too.

export type ControlTarget = { url: string; authToken?: string; /** Local file, as configured (relative paths are from the working directory). */ file: string | null };

const DEFAULT_FILE = "data/control.db";
const isRemote = (url: string) => /^(libsql|https?|wss?):/i.test(url);

/** CONTROL_DATABASE_URL (Turso, a `file:` path or ":memory:" in tests), else data/control.db. Production needs it set. */
export function controlTarget(): ControlTarget {
  const url = process.env.CONTROL_DATABASE_URL?.trim();
  if (url) {
    if (isRemote(url)) return { url, authToken: process.env.CONTROL_AUTH_TOKEN, file: null };
    if (url === ":memory:") return { url, file: null };
    const file = url.startsWith("file:") ? url.slice("file:".length) : url;
    return { url: file, file };
  }
  if (process.env.VERCEL) throw new Error("CONTROL_DATABASE_URL não está configurada.");
  return { url: DEFAULT_FILE, file: DEFAULT_FILE };
}

/** Folder of the local user databases: `users/` beside the control file (data/users by default). */
export function localUsersDir(target = controlTarget()): string {
  // A control database in memory (tests) never puts files in the project.
  if (target.url === ":memory:") return join(tmpdir(), "plannu-users").replace(/\\/g, "/");
  return join(dirname(target.file ?? DEFAULT_FILE), "users").replace(/\\/g, "/");
}

/** A client of the control database with its schema up to date. */
export async function openControl(target = controlTarget()): Promise<DB> {
  const db = openClient(target.url, target.authToken);
  if (target.file) await db.execute("PRAGMA journal_mode = WAL");
  await migrate(db, CONTROL_MIGRATIONS);
  return db;
}
