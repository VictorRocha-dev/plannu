-- Investments, favorites of the market, imports and the cache of the market data. Same rules as V3 to V5: UUIDv7 ids, one
-- workspace per row, composite foreign keys so a row can only point at rows of its own workspace, Row Level Security
-- ENABLE + FORCE with the workspace_isolation policy.
--
-- Money is BIGINT cents. Quantities are DOUBLE PRECISION rounded to 8 decimals by the application (enough for any
-- coin). Rates are fractions (1 = 100% of the CDI, 0.1365 = 13,65% a year). Enums are stored in upper case.
-- "seq" is the order the rows were typed in: rows of the same day count in that order, and a UUID does not promise it.

-- ---- accounts that hold investments

CREATE TABLE investment_accounts (
    id           UUID NOT NULL PRIMARY KEY DEFAULT uuidv7(),
    workspace_id UUID NOT NULL REFERENCES workspaces (id),
    account_id   UUID NOT NULL,
    CONSTRAINT investment_accounts_account_key UNIQUE (workspace_id, account_id),
    CONSTRAINT investment_accounts_account_fk FOREIGN KEY (workspace_id, account_id)
        REFERENCES accounts (workspace_id, id) ON DELETE CASCADE
);

-- ---- imports: each file brought in is one batch that can be undone

CREATE TABLE statement_imports (
    id           UUID                     NOT NULL PRIMARY KEY DEFAULT uuidv7(),
    workspace_id UUID                     NOT NULL REFERENCES workspaces (id),
    source       TEXT                     NOT NULL CHECK (source IN ('OFX', 'CSV')),
    file_name    TEXT                     NOT NULL,
    account_id   UUID,
    card_id      UUID,
    created_at   TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    CONSTRAINT statement_imports_workspace_id_key UNIQUE (workspace_id, id),
    CONSTRAINT statement_imports_account_fk FOREIGN KEY (workspace_id, account_id)
        REFERENCES accounts (workspace_id, id) ON DELETE SET NULL (account_id),
    CONSTRAINT statement_imports_card_fk FOREIGN KEY (workspace_id, card_id)
        REFERENCES cards (workspace_id, id) ON DELETE SET NULL (card_id)
);

CREATE TABLE investment_imports (
    id           UUID                     NOT NULL PRIMARY KEY DEFAULT uuidv7(),
    workspace_id UUID                     NOT NULL REFERENCES workspaces (id),
    source       TEXT                     NOT NULL CHECK (source IN ('B3', 'CSV')),
    file_name    TEXT                     NOT NULL,
    account_id   UUID,
    created_at   TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    CONSTRAINT investment_imports_workspace_id_key UNIQUE (workspace_id, id),
    CONSTRAINT investment_imports_account_fk FOREIGN KEY (workspace_id, account_id)
        REFERENCES accounts (workspace_id, id) ON DELETE SET NULL (account_id)
);

-- The columns of the last CSV imported for an account or a card, to offer them again.
CREATE TABLE csv_presets (
    id           UUID NOT NULL PRIMARY KEY DEFAULT uuidv7(),
    workspace_id UUID NOT NULL REFERENCES workspaces (id),
    account_id   UUID,
    card_id      UUID,
    mapping      TEXT NOT NULL,
    CONSTRAINT csv_presets_one_target CHECK ((account_id IS NULL) <> (card_id IS NULL)),
    CONSTRAINT csv_presets_account_key UNIQUE (workspace_id, account_id),
    CONSTRAINT csv_presets_card_key UNIQUE (workspace_id, card_id),
    CONSTRAINT csv_presets_account_fk FOREIGN KEY (workspace_id, account_id)
        REFERENCES accounts (workspace_id, id) ON DELETE CASCADE,
    CONSTRAINT csv_presets_card_fk FOREIGN KEY (workspace_id, card_id)
        REFERENCES cards (workspace_id, id) ON DELETE CASCADE
);

-- ---- investments and their moves

-- The account is cleared when it is deleted (the application refuses to delete an account that holds investments).
CREATE TABLE investments (
    id           UUID                     NOT NULL PRIMARY KEY DEFAULT uuidv7(),
    workspace_id UUID                     NOT NULL REFERENCES workspaces (id),
    account_id   UUID,
    class        TEXT                     NOT NULL CHECK (class IN ('FIXED', 'STOCK', 'FII', 'ETF', 'BDR', 'CRYPTO', 'FUND')),
    name         TEXT                     NOT NULL,
    symbol       TEXT,
    product      TEXT CHECK (product IN ('CDB', 'LCI', 'LCA', 'TREASURY', 'SAVINGS', 'BOX', 'DEBENTURE', 'OTHER')),
    index_kind   TEXT CHECK (index_kind IN ('CDI', 'SELIC', 'PREFIXED', 'IPCA', 'SAVINGS')),
    rate         DOUBLE PRECISION,
    maturity     DATE,
    created_at   TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    CONSTRAINT investments_workspace_id_key UNIQUE (workspace_id, id),
    CONSTRAINT investments_account_fk FOREIGN KEY (workspace_id, account_id)
        REFERENCES accounts (workspace_id, id) ON DELETE SET NULL (account_id)
);

CREATE INDEX investments_by_account_idx ON investments (workspace_id, account_id);

CREATE TABLE investment_moves (
    id              UUID                     NOT NULL PRIMARY KEY DEFAULT uuidv7(),
    workspace_id    UUID                     NOT NULL REFERENCES workspaces (id),
    seq             BIGINT                   GENERATED ALWAYS AS IDENTITY,
    investment_id   UUID                     NOT NULL,
    kind            TEXT                     NOT NULL CHECK (kind IN ('BUY', 'SELL', 'DIVIDEND', 'VALUE')),
    date            DATE                     NOT NULL,
    quantity        DOUBLE PRECISION,
    amount_cents    BIGINT                   NOT NULL CHECK (amount_cents >= 0),
    -- A sell that leaves nothing behind, whatever the estimate said.
    closes          BOOLEAN                  NOT NULL DEFAULT false,
    -- Sells: what the part sold had cost, fixed the day it was registered.
    cost_out_cents  BIGINT,
    import_batch_id UUID,
    -- What identifies the row of the file it came from, so the same file twice brings nothing new.
    import_key      TEXT,
    created_at      TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    CONSTRAINT investment_moves_workspace_id_key UNIQUE (workspace_id, id),
    CONSTRAINT investment_moves_investment_fk FOREIGN KEY (workspace_id, investment_id)
        REFERENCES investments (workspace_id, id) ON DELETE CASCADE,
    CONSTRAINT investment_moves_import_fk FOREIGN KEY (workspace_id, import_batch_id)
        REFERENCES investment_imports (workspace_id, id) ON DELETE SET NULL (import_batch_id)
);

CREATE INDEX investment_moves_by_investment_idx ON investment_moves (workspace_id, investment_id, date);
CREATE INDEX investment_moves_by_key_idx ON investment_moves (workspace_id, import_key) WHERE import_key IS NOT NULL;

-- The lançamentos of a move carry its id and what they are: they are only changed through the move. The columns of an
-- import say which batch brought a lançamento and which row of the file it was.
ALTER TABLE transactions
    ADD COLUMN investment_move_id UUID,
    ADD COLUMN investment_kind    TEXT CHECK (investment_kind IN ('BUY', 'SELL', 'DIVIDEND', 'GAIN')),
    ADD COLUMN import_batch_id    UUID,
    ADD COLUMN import_key         TEXT,
    ADD CONSTRAINT transactions_investment_move_fk FOREIGN KEY (workspace_id, investment_move_id)
        REFERENCES investment_moves (workspace_id, id) ON DELETE CASCADE,
    ADD CONSTRAINT transactions_import_fk FOREIGN KEY (workspace_id, import_batch_id)
        REFERENCES statement_imports (workspace_id, id) ON DELETE SET NULL (import_batch_id);

CREATE INDEX transactions_by_investment_move_idx ON transactions (workspace_id, investment_move_id)
    WHERE investment_move_id IS NOT NULL;
CREATE INDEX transactions_by_import_batch_idx ON transactions (workspace_id, import_batch_id)
    WHERE import_batch_id IS NOT NULL;
CREATE INDEX transactions_by_import_key_idx ON transactions (workspace_id, import_key) WHERE import_key IS NOT NULL;

-- ---- favorites of the market, in folders of the person's own

CREATE TABLE watchlist (
    id           UUID                     NOT NULL PRIMARY KEY DEFAULT uuidv7(),
    workspace_id UUID                     NOT NULL REFERENCES workspaces (id),
    seq          BIGINT                   GENERATED ALWAYS AS IDENTITY,
    class        TEXT                     NOT NULL CHECK (class IN ('STOCK', 'FII', 'ETF', 'BDR', 'CRYPTO')),
    symbol       TEXT                     NOT NULL,
    name         TEXT                     NOT NULL,
    created_at   TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    CONSTRAINT watchlist_paper_key UNIQUE (workspace_id, class, symbol),
    CONSTRAINT watchlist_workspace_id_key UNIQUE (workspace_id, id)
);

CREATE TABLE watch_folders (
    id           UUID    NOT NULL PRIMARY KEY DEFAULT uuidv7(),
    workspace_id UUID    NOT NULL REFERENCES workspaces (id),
    name         TEXT    NOT NULL,
    position     INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT watch_folders_workspace_id_key UNIQUE (workspace_id, id)
);

CREATE UNIQUE INDEX watch_folders_name_key ON watch_folders (workspace_id, lower(name));

CREATE TABLE watch_folder_items (
    workspace_id UUID NOT NULL REFERENCES workspaces (id),
    folder_id    UUID NOT NULL,
    watch_id     UUID NOT NULL,
    PRIMARY KEY (folder_id, watch_id),
    CONSTRAINT watch_folder_items_folder_fk FOREIGN KEY (workspace_id, folder_id)
        REFERENCES watch_folders (workspace_id, id) ON DELETE CASCADE,
    CONSTRAINT watch_folder_items_watch_fk FOREIGN KEY (workspace_id, watch_id)
        REFERENCES watchlist (workspace_id, id) ON DELETE CASCADE
);

CREATE INDEX watch_folder_items_by_watch_idx ON watch_folder_items (workspace_id, watch_id);

-- ---- market data already fetched
-- Public prices and rates, the same for everybody: no workspace_id and no Row Level Security. Only the server writes
-- them, from what the providers answered.

CREATE TABLE market_cache (
    key        TEXT   NOT NULL PRIMARY KEY,
    payload    TEXT   NOT NULL,
    fetched_at BIGINT NOT NULL
);

CREATE TABLE market_rates (
    series TEXT             NOT NULL CHECK (series IN ('CDI', 'SELIC', 'IPCA', 'SAVINGS')),
    date   DATE             NOT NULL,
    value  DOUBLE PRECISION NOT NULL,
    PRIMARY KEY (series, date)
);

-- ---- Row Level Security

ALTER TABLE investment_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE investment_accounts FORCE ROW LEVEL SECURITY;
CREATE POLICY workspace_isolation ON investment_accounts
    USING (workspace_id = app_current_workspace())
    WITH CHECK (workspace_id = app_current_workspace());

ALTER TABLE statement_imports ENABLE ROW LEVEL SECURITY;
ALTER TABLE statement_imports FORCE ROW LEVEL SECURITY;
CREATE POLICY workspace_isolation ON statement_imports
    USING (workspace_id = app_current_workspace())
    WITH CHECK (workspace_id = app_current_workspace());

ALTER TABLE investment_imports ENABLE ROW LEVEL SECURITY;
ALTER TABLE investment_imports FORCE ROW LEVEL SECURITY;
CREATE POLICY workspace_isolation ON investment_imports
    USING (workspace_id = app_current_workspace())
    WITH CHECK (workspace_id = app_current_workspace());

ALTER TABLE csv_presets ENABLE ROW LEVEL SECURITY;
ALTER TABLE csv_presets FORCE ROW LEVEL SECURITY;
CREATE POLICY workspace_isolation ON csv_presets
    USING (workspace_id = app_current_workspace())
    WITH CHECK (workspace_id = app_current_workspace());

ALTER TABLE investments ENABLE ROW LEVEL SECURITY;
ALTER TABLE investments FORCE ROW LEVEL SECURITY;
CREATE POLICY workspace_isolation ON investments
    USING (workspace_id = app_current_workspace())
    WITH CHECK (workspace_id = app_current_workspace());

ALTER TABLE investment_moves ENABLE ROW LEVEL SECURITY;
ALTER TABLE investment_moves FORCE ROW LEVEL SECURITY;
CREATE POLICY workspace_isolation ON investment_moves
    USING (workspace_id = app_current_workspace())
    WITH CHECK (workspace_id = app_current_workspace());

ALTER TABLE watchlist ENABLE ROW LEVEL SECURITY;
ALTER TABLE watchlist FORCE ROW LEVEL SECURITY;
CREATE POLICY workspace_isolation ON watchlist
    USING (workspace_id = app_current_workspace())
    WITH CHECK (workspace_id = app_current_workspace());

ALTER TABLE watch_folders ENABLE ROW LEVEL SECURITY;
ALTER TABLE watch_folders FORCE ROW LEVEL SECURITY;
CREATE POLICY workspace_isolation ON watch_folders
    USING (workspace_id = app_current_workspace())
    WITH CHECK (workspace_id = app_current_workspace());

ALTER TABLE watch_folder_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE watch_folder_items FORCE ROW LEVEL SECURITY;
CREATE POLICY workspace_isolation ON watch_folder_items
    USING (workspace_id = app_current_workspace())
    WITH CHECK (workspace_id = app_current_workspace());
