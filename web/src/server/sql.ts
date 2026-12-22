import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { createClient, type Client, type InStatement, type InValue, type Transaction, type TransactionMode } from "@libsql/client";

/** A libSQL client (the control database): a local file, ":memory:" in tests, or Turso in the cloud. */
export type DB = Client;
export type Executor = Pick<Client, "execute">;
type Args = InValue[] | Record<string, InValue | undefined>;

export interface Q {
  all<T = Record<string, unknown>>(sql: string, args?: Args): Promise<T[]>;
  get<T = Record<string, unknown>>(sql: string, args?: Args): Promise<T | undefined>;
  run(sql: string, args?: Args): Promise<{ changes: number; lastInsertRowid: number }>;
}

const clean = (args: Args): InValue[] | Record<string, InValue> =>
  Array.isArray(args) ? args.map((v) => (v === undefined ? null : v)) : Object.fromEntries(Object.entries(args).map(([k, v]) => [k, v === undefined ? null : v]));

const plain = (v: unknown) => (typeof v === "bigint" ? Number(v) : v);

/** Query helpers bound to a client or a transaction. Rows come back as plain objects. */
export function sql(ex: Executor): Q {
  const all = async <T>(text: string, args: Args = []) => {
    const rs = await ex.execute({ sql: text, args: clean(args) });
    return rs.rows.map((row) => Object.fromEntries(rs.columns.map((c, i) => [c, plain(row[i])])) as T);
  };
  return {
    all,
    get: async <T>(text: string, args: Args = []) => (await all<T>(text, args))[0],
    run: async (text, args = []) => {
      const rs = await ex.execute({ sql: text, args: clean(args) });
      return { changes: rs.rowsAffected, lastInsertRowid: Number(rs.lastInsertRowid ?? 0) };
    },
  };
}

const isRemoteUrl = (url: string) => /^(libsql|https?|wss?):/i.test(url);

/**
 * A client for a database: a remote URL (libsql://, https://), ":memory:", a `file:` URL or a plain path (created with its folder).
 * Foreign keys are on for every connection of a local client: libSQL opens a new connection after each transaction and
 * SQLite keeps the pragma per connection, so it is set again then. Remote connections are the server's.
 */
export function openClient(target: string, authToken?: string): DB {
  if (isRemoteUrl(target)) return createClient({ url: target, authToken });
  if (target === ":memory:") return withForeignKeys(createClient({ url: ":memory:" }));
  const path = target.startsWith("file:") ? target.slice("file:".length) : target;
  mkdirSync(dirname(resolve(/* turbopackIgnore: true */ path)), { recursive: true });
  const client = withForeignKeys(createClient({ url: `file:${path}` }));
  client.transaction = ((mode?: TransactionMode) => fileTransaction(path, mode)) as DB["transaction"];
  return client;
}

/**
 * A transaction of a local file on a connection of its own, closed when the transaction ends. libSQL's own leaves the
 * connection of each transaction open until garbage collection, which keeps the file locked on Windows.
 */
async function fileTransaction(path: string, mode: TransactionMode = "write"): Promise<Transaction> {
  const connection = createClient({ url: `file:${path}` });
  let open = false;
  const finish = async (statement: string) => {
    if (!open) return;
    open = false;
    try {
      await connection.execute(statement);
    } finally {
      connection.close();
    }
  };
  try {
    await connection.execute("PRAGMA busy_timeout = 5000");
    await connection.execute(FOREIGN_KEYS);
    await connection.execute(mode === "write" ? "BEGIN IMMEDIATE" : mode === "read" ? "BEGIN DEFERRED" : "BEGIN DEFERRED");
    open = true;
  } catch (err) {
    connection.close();
    throw err;
  }
  const transaction = {
    execute: (stmt: InStatement) => connection.execute(stmt),
    batch: async (stmts: InStatement[]) => {
      const out = [];
      for (const stmt of stmts) out.push(await connection.execute(stmt));
      return out;
    },
    executeMultiple: async () => {
      throw new Error("executeMultiple is not available inside a transaction.");
    },
    commit: () => finish("COMMIT"),
    rollback: () => finish("ROLLBACK"),
    close: () => void finish("ROLLBACK").catch(() => undefined),
    get closed() {
      return !open;
    },
  };
  return transaction as unknown as Transaction;
}

const FOREIGN_KEYS = "PRAGMA foreign_keys = ON";

function withForeignKeys(client: DB): DB {
  // The local client runs a statement synchronously up to its first await, so the pragma is in place before any other one.
  void client.execute(FOREIGN_KEYS).catch(() => undefined);
  const open = client.transaction.bind(client);
  client.transaction = (async (mode?: TransactionMode) => {
    const t = await open(mode);
    // The transaction took the connection; the next statement opens another one.
    void client.execute(FOREIGN_KEYS).catch(() => undefined);
    return t;
  }) as DB["transaction"];
  return client;
}

/**
 * Applies pending migrations; the applied count lives in schema_version (Turso rejects PRAGMA user_version).
 * Each migration and its version bump run in one transaction: a failure leaves the database as it was before that migration.
 * One script per migration (BEGIN ... COMMIT in a single call) keeps the work on one connection, local or remote.
 */
export async function migrate(db: DB, migrations: readonly string[]) {
  await db.execute("CREATE TABLE IF NOT EXISTS schema_version (version INTEGER NOT NULL)");
  await db.execute("INSERT INTO schema_version (version) SELECT 0 WHERE NOT EXISTS (SELECT 1 FROM schema_version)");
  const q = sql(db);
  let version = (await q.get<{ version: number }>("SELECT version FROM schema_version"))?.version ?? 0;
  for (; version < migrations.length; version++) {
    const body = migrations[version].trim().replace(/;?$/, ";");
    try {
      await db.executeMultiple(`BEGIN IMMEDIATE;\n${body}\nUPDATE schema_version SET version = ${version + 1};\nCOMMIT;`);
    } catch (err) {
      // The local client already rolled back; a remote stream rolls back when it closes.
      await db.execute("ROLLBACK").catch(() => undefined);
      throw err;
    }
  }
  await db.execute(FOREIGN_KEYS);
}
