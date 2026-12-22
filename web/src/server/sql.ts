import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { createClient, type Client, type InStatement, type InValue, type Transaction, type TransactionMode } from "@libsql/client";

/** A libSQL client: a local file, ":memory:" in tests, or Turso in the cloud. */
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

/**
 * Market data (quotes, history, rates, the B3 list) is shared by every user and lives in the control database. A user's
 * client and the helpers made from it point there; anything not linked (tests, scripts) keeps it in its own tables.
 */
const marketLinks = new WeakMap<object, Q>();

export function linkMarket<T extends object>(target: T, market: Q): T {
  marketLinks.set(target, market);
  return target;
}

/** Where the market tables of `q` are. */
export const marketQ = (q: Q): Q => marketLinks.get(q) ?? q;

/** Query helpers bound to a client or a transaction. Rows come back as plain objects. */
export function sql(ex: Executor): Q {
  const q = helpers(ex);
  const market = marketLinks.get(ex);
  return market ? linkMarket(q, market) : q;
}

function helpers(ex: Executor): Q {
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

/** Runs `fn` in a write transaction: commits when it resolves, rolls back when it throws. */
export async function tx<T>(db: DB, fn: (q: Q) => Promise<T>): Promise<T> {
  const t = await db.transaction("write");
  const market = marketLinks.get(db);
  try {
    const q = sql(t);
    const out = await fn(market ? linkMarket(q, market) : q);
    await t.commit();
    return out;
  } catch (err) {
    await t.rollback();
    throw err;
  } finally {
    t.close();
  }
}

/** Local database file (PLANNU_DB or data/plannu.db); null with Turso or in memory. */
export function localFile(): string | null {
  if (process.env.TURSO_DATABASE_URL || process.env.PLANNU_DB === ":memory:") return null;
  return resolve(/* turbopackIgnore: true */ process.cwd(), process.env.PLANNU_DB ?? "data/plannu.db");
}

/** Turso when TURSO_DATABASE_URL is set; otherwise the local file. */
export function createDb(file?: string): DB {
  const url = process.env.TURSO_DATABASE_URL;
  if (url && file === undefined) return openClient(url, process.env.TURSO_AUTH_TOKEN);
  return openClient(file ?? localFile() ?? ":memory:");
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
 * Schema. Money in signed cents (expenses negative). A transfer is one row: account_id is the source,
 * to_account_id the destination, amount positive. Card items carry card_id + invoice_month (the month the bill is due).
 */
export const MIGRATIONS: string[] = [
  `CREATE TABLE accounts (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     name TEXT NOT NULL,
     institution TEXT,
     kind TEXT NOT NULL DEFAULT 'checking' CHECK (kind IN ('checking','savings','investment','cash','other')),
     color TEXT,
     archived INTEGER NOT NULL DEFAULT 0,
     hide_balance INTEGER NOT NULL DEFAULT 0,
     include_in_total INTEGER NOT NULL DEFAULT 1,
     position INTEGER NOT NULL DEFAULT 0,
     external_id TEXT UNIQUE,
     created_at TEXT NOT NULL DEFAULT (datetime('now'))
   );
   CREATE TABLE cards (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     name TEXT NOT NULL,
     institution TEXT,
     color TEXT,
     limit_cents INTEGER NOT NULL DEFAULT 0,
     closing_day INTEGER NOT NULL CHECK (closing_day BETWEEN 1 AND 31),
     due_day INTEGER NOT NULL CHECK (due_day BETWEEN 1 AND 31),
     payment_account_id INTEGER REFERENCES accounts(id),
     archived INTEGER NOT NULL DEFAULT 0,
     position INTEGER NOT NULL DEFAULT 0,
     external_id TEXT UNIQUE,
     created_at TEXT NOT NULL DEFAULT (datetime('now'))
   );
   CREATE TABLE categories (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     name TEXT NOT NULL,
     kind TEXT NOT NULL CHECK (kind IN ('expense','income','system')),
     color TEXT NOT NULL DEFAULT '9ca3af',
     icon TEXT NOT NULL DEFAULT 'other',
     parent_id INTEGER REFERENCES categories(id),
     archived INTEGER NOT NULL DEFAULT 0,
     system_key TEXT UNIQUE,
     external_id TEXT UNIQUE,
     created_at TEXT NOT NULL DEFAULT (datetime('now'))
   );
   CREATE TABLE tags (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     name TEXT NOT NULL UNIQUE COLLATE NOCASE,
     external_id TEXT UNIQUE
   );
   CREATE TABLE transactions (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     type TEXT NOT NULL CHECK (type IN ('expense','income','transfer','adjustment','invoice_payment')),
     description TEXT NOT NULL,
     amount_cents INTEGER NOT NULL,
     date TEXT NOT NULL,
     purchase_date TEXT NOT NULL,
     paid INTEGER NOT NULL DEFAULT 1,
     account_id INTEGER REFERENCES accounts(id),
     to_account_id INTEGER REFERENCES accounts(id),
     card_id INTEGER REFERENCES cards(id),
     invoice_month TEXT,
     category_id INTEGER REFERENCES categories(id),
     notes TEXT,
     series_id TEXT,
     series_kind TEXT CHECK (series_kind IN ('installment','fixed')),
     periodicity TEXT,
     installment_number INTEGER,
     installment_total INTEGER,
     external_id TEXT UNIQUE,
     created_at TEXT NOT NULL DEFAULT (datetime('now')),
     CHECK ((account_id IS NULL) <> (card_id IS NULL) OR type = 'invoice_payment')
   );
   CREATE INDEX transactions_date ON transactions(date);
   CREATE INDEX transactions_account ON transactions(account_id, date);
   CREATE INDEX transactions_card_invoice ON transactions(card_id, invoice_month);
   CREATE INDEX transactions_series ON transactions(series_id);
   CREATE INDEX transactions_category ON transactions(category_id);
   CREATE TABLE transaction_tags (
     transaction_id INTEGER NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
     tag_id INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
     PRIMARY KEY (transaction_id, tag_id)
   );
   CREATE TABLE budgets (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
     month TEXT,
     amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
     UNIQUE (category_id, month)
   );
   CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
   INSERT INTO categories (name, kind, color, icon, system_key) VALUES
     ('Transferências', 'system', '129e3f', 'transfer', 'transfer'),
     ('Pagamento de fatura', 'system', '64748b', 'card', 'invoice_payment'),
     ('Ajustes de saldo', 'expense', '9ca3af', 'adjust', 'adjustment_out'),
     ('Ajustes de saldo (entrada)', 'income', '9ca3af', 'adjust', 'adjustment_in');`,
  // Agenda appointments: one row per series; done marks are per occurrence.
  `CREATE TABLE appointments (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     title TEXT NOT NULL,
     location TEXT,
     date TEXT NOT NULL,
     time TEXT NOT NULL,
     repeat TEXT NOT NULL DEFAULT 'none' CHECK (repeat IN ('none','weekly','monthly','yearly')),
     created_at TEXT NOT NULL DEFAULT (datetime('now'))
   );
   CREATE INDEX appointments_date ON appointments(date);
   CREATE TABLE appointment_done (
     appointment_id INTEGER NOT NULL REFERENCES appointments(id) ON DELETE CASCADE,
     date TEXT NOT NULL,
     PRIMARY KEY (appointment_id, date)
   );`,
  // Files of a lançamento. `content` is the last column: reading only the metadata never loads it.
  `CREATE TABLE attachments (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     transaction_id INTEGER NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
     name TEXT NOT NULL,
     mime TEXT NOT NULL,
     size INTEGER NOT NULL,
     created_at TEXT NOT NULL DEFAULT (datetime('now')),
     content BLOB NOT NULL
   );
   CREATE INDEX attachments_transaction ON attachments(transaction_id);`,
  // Spending limits left the product.
  `DROP TABLE budgets;`,
  // Emergency reserve: one plan, and the accounts whose balance counts toward it.
  `CREATE TABLE reserve (
     id INTEGER PRIMARY KEY CHECK (id = 1),
     target_cents INTEGER NOT NULL CHECK (target_cents > 0),
     extra_cents INTEGER NOT NULL DEFAULT 0 CHECK (extra_cents >= 0),
     cdi_share REAL NOT NULL DEFAULT 1,
     cdi_rate REAL NOT NULL,
     plan_mode TEXT NOT NULL DEFAULT 'monthly' CHECK (plan_mode IN ('monthly','date')),
     monthly_cents INTEGER NOT NULL DEFAULT 0,
     target_month TEXT,
     milestones TEXT,
     celebrated_cents INTEGER NOT NULL DEFAULT 0,
     yield_since TEXT NOT NULL,
     created_at TEXT NOT NULL DEFAULT (datetime('now'))
   );
   CREATE TABLE reserve_accounts (
     account_id INTEGER PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE
   );`,
  // Other kinds of yield, and moves made on the reserve page, with the reason of a withdrawal.
  `ALTER TABLE reserve ADD COLUMN yield_kind TEXT NOT NULL DEFAULT 'cdi' CHECK (yield_kind IN ('cdi','savings','fixed','none'));
   ALTER TABLE reserve ADD COLUMN fixed_rate REAL NOT NULL DEFAULT 0;
   UPDATE reserve SET yield_kind = 'none' WHERE cdi_share = 0;
   ALTER TABLE transactions ADD COLUMN reserve_kind TEXT CHECK (reserve_kind IN ('deposit','withdrawal','yield'));
   ALTER TABLE transactions ADD COLUMN reserve_reason TEXT;
   UPDATE transactions SET reserve_kind = 'yield' WHERE type = 'adjustment' AND description = 'Rendimento da reserva';`,
  // Budget: the month's income in parts, each with its categories. A category with part_id NULL is kept out of the part of its main one.
  `CREATE TABLE budget (
     id INTEGER PRIMARY KEY CHECK (id = 1),
     income_cents INTEGER NOT NULL CHECK (income_cents > 0),
     since TEXT NOT NULL,
     created_at TEXT NOT NULL DEFAULT (datetime('now'))
   );
   CREATE TABLE budget_parts (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     name TEXT NOT NULL,
     icon TEXT NOT NULL,
     kind TEXT NOT NULL DEFAULT 'spending' CHECK (kind IN ('spending','saving')),
     amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
     position INTEGER NOT NULL DEFAULT 0
   );
   CREATE TABLE budget_categories (
     category_id INTEGER PRIMARY KEY REFERENCES categories(id) ON DELETE CASCADE,
     part_id INTEGER REFERENCES budget_parts(id) ON DELETE CASCADE
   );
   CREATE TABLE budget_months (
     month TEXT PRIMARY KEY,
     income_cents INTEGER NOT NULL CHECK (income_cents > 0)
   );
   CREATE TABLE budget_month_parts (
     month TEXT NOT NULL,
     part_id INTEGER NOT NULL REFERENCES budget_parts(id) ON DELETE CASCADE,
     amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
     PRIMARY KEY (month, part_id)
   );
   ALTER TABLE transactions ADD COLUMN budget_rule TEXT CHECK (budget_rule IN ('part','free','out'));
   ALTER TABLE transactions ADD COLUMN budget_part_id INTEGER REFERENCES budget_parts(id);`,
  // The part of an expense is picked on the lançamento, no longer by its category, and the amount to split does not have to be the income.
  `DROP TABLE budget_categories;
   ALTER TABLE budget RENAME COLUMN income_cents TO total_cents;
   ALTER TABLE budget_months RENAME COLUMN income_cents TO total_cents;
   ALTER TABLE budget_parts ADD COLUMN color TEXT NOT NULL DEFAULT '5468dc';
   UPDATE budget_parts SET color = CASE position % 7 WHEN 0 THEN '5468dc' WHEN 1 THEN 'e8632c' WHEN 2 THEN '2488bd' WHEN 3 THEN 'c2417f' WHEN 4 THEN 'b97d0c' WHEN 5 THEN '8457d1' ELSE 'd0445c' END;
   UPDATE transactions SET budget_rule = NULL WHERE budget_rule = 'out';`,
  // Investments: the accounts that hold them, each investment with its moves, and the market data already fetched.
  // The lançamentos of a move carry its id: they are only changed through the move.
  `CREATE TABLE investment_accounts (
     account_id INTEGER PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE
   );
   CREATE TABLE investments (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     account_id INTEGER REFERENCES accounts(id) ON DELETE SET NULL,
     class TEXT NOT NULL CHECK (class IN ('fixed','stock','fii','etf','bdr','crypto','fund')),
     name TEXT NOT NULL,
     symbol TEXT,
     product TEXT,
     index_kind TEXT CHECK (index_kind IN ('cdi','selic','prefixed','ipca','savings')),
     rate REAL,
     maturity TEXT,
     created_at TEXT NOT NULL DEFAULT (datetime('now'))
   );
   CREATE TABLE investment_moves (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     investment_id INTEGER NOT NULL REFERENCES investments(id) ON DELETE CASCADE,
     kind TEXT NOT NULL CHECK (kind IN ('buy','sell','dividend','value')),
     date TEXT NOT NULL,
     quantity REAL,
     amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
     closes INTEGER NOT NULL DEFAULT 0,
     cost_out_cents INTEGER,
     created_at TEXT NOT NULL DEFAULT (datetime('now'))
   );
   CREATE INDEX investment_moves_investment ON investment_moves(investment_id, date);
   CREATE TABLE market_cache (key TEXT PRIMARY KEY, payload TEXT NOT NULL, fetched_at INTEGER NOT NULL);
   CREATE TABLE market_rates (series TEXT NOT NULL, date TEXT NOT NULL, value REAL NOT NULL, PRIMARY KEY (series, date));
   ALTER TABLE transactions ADD COLUMN investment_move_id INTEGER;
   ALTER TABLE transactions ADD COLUMN investment_kind TEXT CHECK (investment_kind IN ('buy','sell','dividend','gain'));
   CREATE INDEX transactions_investment_move ON transactions(investment_move_id);`,
  // Favorites of the market: papers and coins to follow, in folders of the person's own.
  `CREATE TABLE watchlist (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     class TEXT NOT NULL CHECK (class IN ('stock','fii','etf','bdr','crypto')),
     symbol TEXT NOT NULL,
     name TEXT NOT NULL,
     created_at TEXT NOT NULL DEFAULT (datetime('now')),
     UNIQUE (class, symbol)
   );
   CREATE TABLE watch_folders (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     name TEXT NOT NULL,
     position INTEGER NOT NULL DEFAULT 0
   );
   CREATE TABLE watch_folder_items (
     folder_id INTEGER NOT NULL REFERENCES watch_folders(id) ON DELETE CASCADE,
     watch_id INTEGER NOT NULL REFERENCES watchlist(id) ON DELETE CASCADE,
     PRIMARY KEY (folder_id, watch_id)
   );`,
  // Imports: each file brought in is one batch that can be undone. `import_key` is what identifies a row of the file
  // (the FITID of an OFX, or a hash of the line), so the same file twice brings nothing new.
  `CREATE TABLE import_batches (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     kind TEXT NOT NULL CHECK (kind IN ('statement','investments')),
     source TEXT NOT NULL,
     file_name TEXT NOT NULL,
     account_id INTEGER REFERENCES accounts(id) ON DELETE SET NULL,
     card_id INTEGER REFERENCES cards(id) ON DELETE SET NULL,
     created_at TEXT NOT NULL DEFAULT (datetime('now'))
   );
   ALTER TABLE transactions ADD COLUMN import_batch_id INTEGER REFERENCES import_batches(id) ON DELETE SET NULL;
   ALTER TABLE transactions ADD COLUMN import_key TEXT;
   CREATE INDEX transactions_import ON transactions(import_key);
   ALTER TABLE investment_moves ADD COLUMN import_batch_id INTEGER REFERENCES import_batches(id) ON DELETE SET NULL;
   ALTER TABLE investment_moves ADD COLUMN import_key TEXT;
   CREATE INDEX investment_moves_import ON investment_moves(import_key);`,
];

/** How many migrations an existing database still misses. */
export async function pendingMigrations(db: DB, migrations: readonly string[] = MIGRATIONS): Promise<number> {
  const q = sql(db);
  if (!(await q.get("SELECT 1 FROM sqlite_master WHERE name = 'schema_version'"))) return migrations.length;
  return migrations.length - ((await q.get<{ version: number }>("SELECT version FROM schema_version"))?.version ?? 0);
}

/**
 * Applies pending migrations; the applied count lives in schema_version (Turso rejects PRAGMA user_version).
 * Each migration and its version bump run in one transaction: a failure leaves the database as it was before that migration.
 * One script per migration (BEGIN ... COMMIT in a single call) keeps the work on one connection, local or remote.
 */
export async function migrate(db: DB, migrations: readonly string[] = MIGRATIONS) {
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
