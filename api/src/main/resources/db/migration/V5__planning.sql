-- Planning: the budget, the emergency reserve, the agenda's appointments and the preferences of the workspace. Same
-- rules as V3 and V4: UUIDv7 ids, one workspace per row, composite foreign keys so a row can only point at rows of
-- its own workspace, Row Level Security ENABLE + FORCE with the workspace_isolation policy.
--
-- A workspace has at most one budget, one reserve and one set of preferences: their tables are unique on workspace_id.
-- Money is BIGINT cents. Months are "YYYY-MM" text, like the invoice months of the ledger.

-- ---- budget

CREATE TABLE budgets (
    id           UUID                     NOT NULL PRIMARY KEY DEFAULT uuidv7(),
    workspace_id UUID                     NOT NULL UNIQUE REFERENCES workspaces (id),
    -- What the user wants to organize in a month: the salary, or any other amount.
    total_cents  BIGINT                   NOT NULL CHECK (total_cents > 0),
    -- First month of the budget: the past months it did not exist are not given values of their own.
    since_month  TEXT                     NOT NULL CHECK (since_month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
    created_at   TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

CREATE TABLE budget_parts (
    id           UUID                     NOT NULL PRIMARY KEY DEFAULT uuidv7(),
    workspace_id UUID                     NOT NULL REFERENCES workspaces (id),
    name         TEXT                     NOT NULL,
    icon         TEXT                     NOT NULL,
    color        TEXT                     NOT NULL,
    kind         TEXT                     NOT NULL DEFAULT 'SPENDING' CHECK (kind IN ('SPENDING', 'SAVING')),
    amount_cents BIGINT                   NOT NULL CHECK (amount_cents >= 0),
    position     INTEGER                  NOT NULL DEFAULT 0,
    created_at   TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    CONSTRAINT budget_parts_workspace_id_key UNIQUE (workspace_id, id)
);

-- Values of one month that differ from the plan (what the user changed for that month, or what a month had when a
-- new plan replaced the old one).
CREATE TABLE budget_months (
    id           UUID   NOT NULL PRIMARY KEY DEFAULT uuidv7(),
    workspace_id UUID   NOT NULL REFERENCES workspaces (id),
    month        TEXT   NOT NULL CHECK (month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
    total_cents  BIGINT NOT NULL CHECK (total_cents > 0),
    CONSTRAINT budget_months_month_key UNIQUE (workspace_id, month)
);

CREATE TABLE budget_month_parts (
    workspace_id UUID   NOT NULL REFERENCES workspaces (id),
    month        TEXT   NOT NULL,
    part_id      UUID   NOT NULL,
    amount_cents BIGINT NOT NULL CHECK (amount_cents >= 0),
    PRIMARY KEY (part_id, month),
    CONSTRAINT budget_month_parts_month_fk FOREIGN KEY (workspace_id, month)
        REFERENCES budget_months (workspace_id, month) ON DELETE CASCADE,
    CONSTRAINT budget_month_parts_part_fk FOREIGN KEY (workspace_id, part_id)
        REFERENCES budget_parts (workspace_id, id) ON DELETE CASCADE
);

-- The place of an expense in the budget: PART (budget_part_id says which) or FREE ("Livre"); both null = in no part.
-- The application clears the place of the expenses of a part before deleting it, so the key has no ON DELETE action.
ALTER TABLE transactions
    ADD COLUMN budget_rule    TEXT CHECK (budget_rule IN ('PART', 'FREE')),
    ADD COLUMN budget_part_id UUID,
    ADD CONSTRAINT transactions_budget_place_check
        CHECK ((budget_rule IS NOT DISTINCT FROM 'PART') = (budget_part_id IS NOT NULL)),
    ADD CONSTRAINT transactions_budget_part_fk FOREIGN KEY (workspace_id, budget_part_id)
        REFERENCES budget_parts (workspace_id, id);

CREATE INDEX transactions_by_budget_part_idx ON transactions (workspace_id, budget_part_id)
    WHERE budget_part_id IS NOT NULL;

-- ---- emergency reserve

CREATE TABLE reserves (
    id               UUID                     NOT NULL PRIMARY KEY DEFAULT uuidv7(),
    workspace_id     UUID                     NOT NULL UNIQUE REFERENCES workspaces (id),
    target_cents     BIGINT                   NOT NULL CHECK (target_cents > 0),
    -- Money kept outside the linked accounts.
    extra_cents      BIGINT                   NOT NULL DEFAULT 0 CHECK (extra_cents >= 0),
    yield_kind       TEXT                     NOT NULL DEFAULT 'CDI' CHECK (yield_kind IN ('CDI', 'SAVINGS', 'FIXED', 'NONE')),
    -- Rates are fractions: 0.1365 = 13,65% a year; the share of the CDI is 1 for 100%.
    cdi_share        DOUBLE PRECISION         NOT NULL DEFAULT 1,
    cdi_rate         DOUBLE PRECISION         NOT NULL,
    fixed_rate       DOUBLE PRECISION         NOT NULL DEFAULT 0,
    plan_mode        TEXT                     NOT NULL DEFAULT 'MONTHLY' CHECK (plan_mode IN ('MONTHLY', 'DATE')),
    monthly_cents    BIGINT                   NOT NULL DEFAULT 0 CHECK (monthly_cents >= 0),
    target_month     TEXT CHECK (target_month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
    -- Custom steps; null = generated from the target.
    milestones       BIGINT[],
    -- Highest step already celebrated.
    celebrated_cents BIGINT                   NOT NULL DEFAULT 0 CHECK (celebrated_cents >= 0),
    -- Yield is counted from the day after this one.
    yield_since      DATE                     NOT NULL,
    created_at       TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- The accounts whose balance counts toward the reserve. Deleting an account unlinks it.
CREATE TABLE reserve_accounts (
    id           UUID NOT NULL PRIMARY KEY DEFAULT uuidv7(),
    workspace_id UUID NOT NULL REFERENCES workspaces (id),
    account_id   UUID NOT NULL,
    CONSTRAINT reserve_accounts_account_key UNIQUE (workspace_id, account_id),
    CONSTRAINT reserve_accounts_account_fk FOREIGN KEY (workspace_id, account_id)
        REFERENCES accounts (workspace_id, id) ON DELETE CASCADE
);

-- Moves made on the reserve page, and the yield posted to an account.
ALTER TABLE transactions
    ADD COLUMN reserve_kind   TEXT CHECK (reserve_kind IN ('DEPOSIT', 'WITHDRAWAL', 'YIELD')),
    ADD COLUMN reserve_reason TEXT CHECK (reserve_reason IN ('HEALTH', 'CAR', 'HOME', 'JOB', 'FAMILY', 'OTHER'));

-- ---- agenda

-- One row per series; the occurrences are computed when read, and a done mark is kept for each one.
CREATE TABLE appointments (
    id           UUID                     NOT NULL PRIMARY KEY DEFAULT uuidv7(),
    workspace_id UUID                     NOT NULL REFERENCES workspaces (id),
    title        TEXT                     NOT NULL,
    location     TEXT,
    -- The first occurrence.
    date         DATE                     NOT NULL,
    time_of_day  TEXT                     NOT NULL CHECK (time_of_day ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
    repeat_kind  TEXT                     NOT NULL DEFAULT 'NONE' CHECK (repeat_kind IN ('NONE', 'WEEKLY', 'MONTHLY', 'YEARLY')),
    created_at   TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    CONSTRAINT appointments_workspace_id_key UNIQUE (workspace_id, id)
);

CREATE INDEX appointments_by_date_idx ON appointments (workspace_id, date);

CREATE TABLE appointment_done (
    workspace_id   UUID NOT NULL REFERENCES workspaces (id),
    appointment_id UUID NOT NULL,
    date           DATE NOT NULL,
    PRIMARY KEY (appointment_id, date),
    CONSTRAINT appointment_done_appointment_fk FOREIGN KEY (workspace_id, appointment_id)
        REFERENCES appointments (workspace_id, id) ON DELETE CASCADE
);

-- ---- preferences

-- Display preferences of the Configurações screen. They belong to the workspace (as the settings of the old
-- per-user database did), not to the person: see the preferences module.
CREATE TABLE preferences (
    id                 UUID    NOT NULL PRIMARY KEY DEFAULT uuidv7(),
    workspace_id       UUID    NOT NULL UNIQUE REFERENCES workspaces (id),
    -- Order of the days in the transactions list.
    transactions_order TEXT    NOT NULL DEFAULT 'DESC' CHECK (transactions_order IN ('ASC', 'DESC')),
    -- Shows the balance at the end of each day in the transactions list.
    daily_balance      BOOLEAN NOT NULL DEFAULT false
);

-- ---- Row Level Security

ALTER TABLE budgets ENABLE ROW LEVEL SECURITY;
ALTER TABLE budgets FORCE ROW LEVEL SECURITY;
CREATE POLICY workspace_isolation ON budgets
    USING (workspace_id = app_current_workspace())
    WITH CHECK (workspace_id = app_current_workspace());

ALTER TABLE budget_parts ENABLE ROW LEVEL SECURITY;
ALTER TABLE budget_parts FORCE ROW LEVEL SECURITY;
CREATE POLICY workspace_isolation ON budget_parts
    USING (workspace_id = app_current_workspace())
    WITH CHECK (workspace_id = app_current_workspace());

ALTER TABLE budget_months ENABLE ROW LEVEL SECURITY;
ALTER TABLE budget_months FORCE ROW LEVEL SECURITY;
CREATE POLICY workspace_isolation ON budget_months
    USING (workspace_id = app_current_workspace())
    WITH CHECK (workspace_id = app_current_workspace());

ALTER TABLE budget_month_parts ENABLE ROW LEVEL SECURITY;
ALTER TABLE budget_month_parts FORCE ROW LEVEL SECURITY;
CREATE POLICY workspace_isolation ON budget_month_parts
    USING (workspace_id = app_current_workspace())
    WITH CHECK (workspace_id = app_current_workspace());

ALTER TABLE reserves ENABLE ROW LEVEL SECURITY;
ALTER TABLE reserves FORCE ROW LEVEL SECURITY;
CREATE POLICY workspace_isolation ON reserves
    USING (workspace_id = app_current_workspace())
    WITH CHECK (workspace_id = app_current_workspace());

ALTER TABLE reserve_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE reserve_accounts FORCE ROW LEVEL SECURITY;
CREATE POLICY workspace_isolation ON reserve_accounts
    USING (workspace_id = app_current_workspace())
    WITH CHECK (workspace_id = app_current_workspace());

ALTER TABLE appointments ENABLE ROW LEVEL SECURITY;
ALTER TABLE appointments FORCE ROW LEVEL SECURITY;
CREATE POLICY workspace_isolation ON appointments
    USING (workspace_id = app_current_workspace())
    WITH CHECK (workspace_id = app_current_workspace());

ALTER TABLE appointment_done ENABLE ROW LEVEL SECURITY;
ALTER TABLE appointment_done FORCE ROW LEVEL SECURITY;
CREATE POLICY workspace_isolation ON appointment_done
    USING (workspace_id = app_current_workspace())
    WITH CHECK (workspace_id = app_current_workspace());

ALTER TABLE preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE preferences FORCE ROW LEVEL SECURITY;
CREATE POLICY workspace_isolation ON preferences
    USING (workspace_id = app_current_workspace())
    WITH CHECK (workspace_id = app_current_workspace());
