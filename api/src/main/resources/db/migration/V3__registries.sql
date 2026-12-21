-- Registries: categories, tags, accounts and credit cards. Every table belongs to one workspace (the tenant), is
-- protected by Row Level Security exactly like the identity tables (see V2) and gets its privileges for plannu_app
-- from the default privileges set in V2.
--
-- Ids are UUIDv7 (time ordered, so the primary key indexes stay compact). The application also generates them
-- (Hibernate); the default covers inserts made by hand and by SQL.
-- Each table has UNIQUE (workspace_id, id) so that foreign keys between registries are composite: a row can only
-- point at a row of its own workspace, even though foreign key checks themselves bypass Row Level Security.

CREATE TABLE categories (
    id           UUID                     NOT NULL PRIMARY KEY DEFAULT uuidv7(),
    workspace_id UUID                     NOT NULL REFERENCES workspaces (id),
    name         TEXT                     NOT NULL,
    kind         TEXT                     NOT NULL CHECK (kind IN ('EXPENSE', 'INCOME', 'SYSTEM')),
    color        TEXT                     NOT NULL,
    icon         TEXT                     NOT NULL,
    parent_id    UUID,
    archived     BOOLEAN                  NOT NULL DEFAULT false,
    -- Set on the rows the application itself relies on (transfers, invoice payments, balance adjustments).
    system_key   TEXT,
    created_at   TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    CONSTRAINT categories_workspace_id_key UNIQUE (workspace_id, id),
    CONSTRAINT categories_system_key_key UNIQUE (workspace_id, system_key),
    CONSTRAINT categories_not_own_parent CHECK (parent_id IS NULL OR parent_id <> id),
    -- Deleting a category turns its subcategories into main categories (only parent_id is cleared).
    CONSTRAINT categories_parent_fk FOREIGN KEY (workspace_id, parent_id)
        REFERENCES categories (workspace_id, id) ON DELETE SET NULL (parent_id)
);

CREATE TABLE tags (
    id           UUID                     NOT NULL PRIMARY KEY DEFAULT uuidv7(),
    workspace_id UUID                     NOT NULL REFERENCES workspaces (id),
    name         TEXT                     NOT NULL,
    created_at   TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    CONSTRAINT tags_workspace_id_key UNIQUE (workspace_id, id)
);

-- Tag names are unique per workspace regardless of case.
CREATE UNIQUE INDEX tags_name_key ON tags (workspace_id, lower(name));

CREATE TABLE accounts (
    id               UUID                     NOT NULL PRIMARY KEY DEFAULT uuidv7(),
    workspace_id     UUID                     NOT NULL REFERENCES workspaces (id),
    name             TEXT                     NOT NULL,
    institution      TEXT,
    kind             TEXT                     NOT NULL DEFAULT 'CHECKING'
        CHECK (kind IN ('CHECKING', 'SAVINGS', 'INVESTMENT', 'CASH', 'OTHER')),
    color            TEXT,
    archived         BOOLEAN                  NOT NULL DEFAULT false,
    -- Whether the account counts in the overall balance.
    include_in_total BOOLEAN                  NOT NULL DEFAULT true,
    position         INTEGER                  NOT NULL DEFAULT 0,
    created_at       TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    CONSTRAINT accounts_workspace_id_key UNIQUE (workspace_id, id)
);

CREATE TABLE cards (
    id                 UUID                     NOT NULL PRIMARY KEY DEFAULT uuidv7(),
    workspace_id       UUID                     NOT NULL REFERENCES workspaces (id),
    name               TEXT                     NOT NULL,
    institution        TEXT,
    color              TEXT,
    limit_cents        BIGINT                   NOT NULL DEFAULT 0,
    closing_day        INTEGER                  NOT NULL CHECK (closing_day BETWEEN 1 AND 31),
    due_day            INTEGER                  NOT NULL CHECK (due_day BETWEEN 1 AND 31),
    payment_account_id UUID,
    archived           BOOLEAN                  NOT NULL DEFAULT false,
    position           INTEGER                  NOT NULL DEFAULT 0,
    created_at         TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    CONSTRAINT cards_workspace_id_key UNIQUE (workspace_id, id),
    -- Deleting the account that pays a card leaves the card without one.
    CONSTRAINT cards_payment_account_fk FOREIGN KEY (workspace_id, payment_account_id)
        REFERENCES accounts (workspace_id, id) ON DELETE SET NULL (payment_account_id)
);

ALTER TABLE categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE categories FORCE ROW LEVEL SECURITY;
CREATE POLICY workspace_isolation ON categories
    USING (workspace_id = app_current_workspace())
    WITH CHECK (workspace_id = app_current_workspace());

ALTER TABLE tags ENABLE ROW LEVEL SECURITY;
ALTER TABLE tags FORCE ROW LEVEL SECURITY;
CREATE POLICY workspace_isolation ON tags
    USING (workspace_id = app_current_workspace())
    WITH CHECK (workspace_id = app_current_workspace());

ALTER TABLE accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE accounts FORCE ROW LEVEL SECURITY;
CREATE POLICY workspace_isolation ON accounts
    USING (workspace_id = app_current_workspace())
    WITH CHECK (workspace_id = app_current_workspace());

ALTER TABLE cards ENABLE ROW LEVEL SECURITY;
ALTER TABLE cards FORCE ROW LEVEL SECURITY;
CREATE POLICY workspace_isolation ON cards
    USING (workspace_id = app_current_workspace())
    WITH CHECK (workspace_id = app_current_workspace());
