// Schema of the control database: who the users are, where each one's database is, their subscription, and the data every
// user shares (market quotes and rates). Versioned like the user databases (schema_version), applied by `migrate`.
// The billing module reads and writes `subscriptions` and `billing_events`: their columns are a contract, change them only with it.

export const CONTROL_MIGRATIONS: string[] = [
  `CREATE TABLE users (
     id TEXT PRIMARY KEY,
     email TEXT UNIQUE NOT NULL,
     name TEXT,
     image TEXT,
     created_at TEXT NOT NULL,
     last_seen_at TEXT,
     status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','deleted')),
     db_ref TEXT NOT NULL,
     terms_accepted_at TEXT,
     terms_version TEXT
   );
   CREATE TABLE subscriptions (
     user_id TEXT PRIMARY KEY REFERENCES users(id),
     status TEXT NOT NULL CHECK (status IN ('trialing','active','past_due','canceled','expired','comp')),
     plan TEXT CHECK (plan IN ('monthly','yearly') OR plan IS NULL),
     trial_ends_at TEXT,
     current_period_end TEXT,
     asaas_customer_id TEXT,
     asaas_subscription_id TEXT,
     updated_at TEXT NOT NULL
   );
   CREATE TABLE billing_events (
     id TEXT PRIMARY KEY,
     type TEXT NOT NULL,
     payload TEXT NOT NULL,
     received_at TEXT NOT NULL
   );
   -- Magic links of the e-mail sign-in (Auth.js stores only a hash of the token). Sessions are JWTs: no session table.
   CREATE TABLE verification_tokens (
     identifier TEXT NOT NULL,
     token TEXT NOT NULL,
     expires TEXT NOT NULL,
     PRIMARY KEY (identifier, token)
   );
   -- Access token of a user database on Turso (scoped to that database). Local files need none.
   CREATE TABLE user_db_tokens (
     user_id TEXT PRIMARY KEY REFERENCES users(id),
     auth_token TEXT NOT NULL,
     created_at TEXT NOT NULL
   );
   -- Market data shared by every user (same columns as the old per-user tables, which stay unused).
   CREATE TABLE market_cache (key TEXT PRIMARY KEY, payload TEXT NOT NULL, fetched_at INTEGER NOT NULL);
   CREATE TABLE market_rates (series TEXT NOT NULL, date TEXT NOT NULL, value REAL NOT NULL, PRIMARY KEY (series, date));`,
];
