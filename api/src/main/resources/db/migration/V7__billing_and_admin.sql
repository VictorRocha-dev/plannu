-- Billing (one subscription per account) and the read-only admin panel.
--
-- subscriptions belongs to the user's personal workspace, so it follows the same rule as every workspace table: Row Level
-- Security ENABLE + FORCE with the workspace_isolation policy. The two things that must cross workspaces (the Asaas webhook,
-- which knows only an Asaas id, and the admin panel) go through SECURITY DEFINER functions further down.
-- Statuses and plans are upper case in the API; the 7 days of the trial are Plan.TRIAL_DAYS in the code (a test keeps both equal).

-- The last time the person used the app, updated at most once an hour (see identity_provision_user below).
ALTER TABLE users ADD COLUMN last_seen_at TIMESTAMP WITH TIME ZONE;

CREATE TABLE subscriptions (
    workspace_id          UUID                     NOT NULL PRIMARY KEY REFERENCES workspaces (id),
    user_id               UUID                     NOT NULL UNIQUE REFERENCES users (id) ON DELETE CASCADE,
    status                TEXT                     NOT NULL DEFAULT 'TRIALING'
        CHECK (status IN ('TRIALING', 'ACTIVE', 'PAST_DUE', 'CANCELED', 'EXPIRED', 'COMP')),
    plan                  TEXT CHECK (plan IN ('MONTHLY', 'YEARLY')),
    -- The instant the trial ends.
    trial_ends_at         TIMESTAMP WITH TIME ZONE,
    -- The last day the paid period covers, a whole day in Brasília.
    current_period_end    DATE,
    -- The only payer data kept: Asaas ids. The CPF goes to Asaas and is never stored here.
    asaas_customer_id     TEXT,
    asaas_subscription_id TEXT,
    updated_at            TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX subscriptions_by_asaas_subscription_idx ON subscriptions (asaas_subscription_id)
    WHERE asaas_subscription_id IS NOT NULL;

-- Users that already exist get a trial that starts now (before RLS is switched on: this runs as the owner).
INSERT INTO subscriptions (workspace_id, user_id, status, trial_ends_at)
SELECT personal_workspace_id, id, 'TRIALING', now() + interval '7 days' FROM users;

ALTER TABLE subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscriptions FORCE ROW LEVEL SECURITY;
CREATE POLICY workspace_isolation ON subscriptions
    USING (workspace_id = app_current_workspace())
    WITH CHECK (workspace_id = app_current_workspace());

-- Every Asaas subscription an account ever had. The subscriptions row points at the current one only, but a refund or a
-- chargeback of an older one must still reach the account (otherwise subscribing again would let a refunded period stay).
CREATE TABLE subscription_asaas_ids (
    asaas_subscription_id TEXT                     NOT NULL PRIMARY KEY,
    workspace_id          UUID                     NOT NULL REFERENCES workspaces (id),
    created_at            TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

ALTER TABLE subscription_asaas_ids ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscription_asaas_ids FORCE ROW LEVEL SECURITY;
CREATE POLICY workspace_isolation ON subscription_asaas_ids
    USING (workspace_id = app_current_workspace())
    WITH CHECK (workspace_id = app_current_workspace());

-- The Asaas events already handled (the idempotency key). Global, not a workspace's data: the app role can add and drop an
-- event and see which ids exist (ON CONFLICT needs that), but never read the payload back, so a leak through the app would
-- not expose other people's payments.
CREATE TABLE billing_events (
    id          TEXT                     NOT NULL PRIMARY KEY,
    type        TEXT                     NOT NULL,
    -- Without card or document fields (BillingEventRepository removes them).
    payload     TEXT                     NOT NULL,
    received_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);
REVOKE SELECT, UPDATE ON billing_events FROM plannu_app;
GRANT SELECT (id) ON billing_events TO plannu_app;

-- The admin panel counts rows of every workspace, which FORCEd RLS forbids even to the owner. These policies let the owner
-- role (the one that runs this migration, and so the owner of the functions below) read, and only read, these three tables.
-- plannu_app is another role: its queries never match them, only the definer functions run as the owner.
CREATE POLICY owner_read ON subscriptions FOR SELECT TO CURRENT_USER USING (true);
CREATE POLICY owner_read ON transactions FOR SELECT TO CURRENT_USER USING (true);
CREATE POLICY owner_read ON attachments FOR SELECT TO CURRENT_USER USING (true);
CREATE POLICY owner_read ON subscription_asaas_ids FOR SELECT TO CURRENT_USER USING (true);

-- Provisioning, now also starting the trial and the last access. Same contract as V2 (and the same reasoning there).
-- The last access is written only when it is older than an hour: a request inside the hour changes no row.
CREATE OR REPLACE FUNCTION identity_provision_user(p_subject TEXT, p_email TEXT, p_name TEXT)
    RETURNS TABLE (user_id UUID, email TEXT, name TEXT, personal_workspace_id UUID)
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
    v_user      UUID := gen_random_uuid();
    v_workspace UUID := gen_random_uuid();
    v_inserted  UUID;
    v_previous  TEXT;
BEGIN
    INSERT INTO users (id, keycloak_subject, email, name, personal_workspace_id, last_seen_at)
    VALUES (v_user, p_subject, p_email, p_name, v_workspace, now())
    ON CONFLICT (keycloak_subject) DO NOTHING
    RETURNING id INTO v_inserted;

    IF v_inserted IS NOT NULL THEN
        v_previous := current_setting('app.workspace_id', true);
        PERFORM set_config('app.workspace_id', v_workspace::text, true);
        INSERT INTO workspaces (id, name) VALUES (v_workspace, 'Pessoal');
        INSERT INTO workspace_members (workspace_id, user_id, role) VALUES (v_workspace, v_user, 'OWNER');
        INSERT INTO subscriptions (workspace_id, user_id, status, trial_ends_at)
        VALUES (v_workspace, v_user, 'TRIALING', now() + interval '7 days');
        PERFORM set_config('app.workspace_id', coalesce(v_previous, ''), true);
    ELSE
        UPDATE users u SET last_seen_at = now()
        WHERE u.keycloak_subject = p_subject AND (u.last_seen_at IS NULL OR u.last_seen_at < now() - interval '1 hour');
    END IF;

    RETURN QUERY
        SELECT u.id, u.email, u.name, u.personal_workspace_id FROM users u WHERE u.keycloak_subject = p_subject;
END
$$;

-- The webhook knows an Asaas subscription id and no workspace: this answers which workspace it belongs to (now or in the past), and nothing else.
CREATE FUNCTION billing_workspace_of_asaas_subscription(p_asaas_subscription_id TEXT) RETURNS UUID
    LANGUAGE sql
    STABLE
    SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$ SELECT i.workspace_id FROM subscription_asaas_ids i WHERE i.asaas_subscription_id = p_asaas_subscription_id $$;

-- ---- admin panel: the only way across workspaces. Counts and dates, never amounts, balances, descriptions, file names or
-- ---- a person's CPF. Each one runs as the owner with a fixed search_path, and PUBLIC cannot execute it.

CREATE FUNCTION admin_subscription_counts() RETURNS TABLE (status TEXT, plan TEXT, accounts BIGINT)
    LANGUAGE sql
    STABLE
    SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$ SELECT s.status, s.plan, count(*) FROM subscriptions s GROUP BY s.status, s.plan $$;

CREATE FUNCTION admin_trials_ending(p_days INTEGER) RETURNS BIGINT
    LANGUAGE sql
    STABLE
    SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$
    SELECT count(*) FROM subscriptions s
    WHERE s.status = 'TRIALING' AND s.trial_ends_at >= now() AND s.trial_ends_at < now() + make_interval(days => p_days)
$$;

-- New accounts per day (Brasília days), the last p_days including today, with zeros for the empty days.
CREATE FUNCTION admin_signups_per_day(p_days INTEGER) RETURNS TABLE (day DATE, accounts BIGINT)
    LANGUAGE sql
    STABLE
    SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$
    SELECT d::date, count(u.id)
    FROM generate_series((now() AT TIME ZONE 'America/Sao_Paulo')::date - (p_days - 1),
                         (now() AT TIME ZONE 'America/Sao_Paulo')::date, interval '1 day') AS d
    LEFT JOIN users u ON (u.created_at AT TIME ZONE 'America/Sao_Paulo')::date = d::date
    GROUP BY d ORDER BY d
$$;

-- One page of people, with how much they use (counts and bytes of their personal workspace). p_sort is one of name, email,
-- createdAt, lastSeenAt, plan, status, endsAt, transactions, attachmentBytes (anything else sorts by createdAt).
CREATE FUNCTION admin_list_users(p_search TEXT, p_sort TEXT, p_desc BOOLEAN, p_limit INTEGER, p_offset INTEGER)
    RETURNS TABLE (user_id UUID, name TEXT, email TEXT, created_at TIMESTAMP WITH TIME ZONE,
                   last_seen_at TIMESTAMP WITH TIME ZONE, plan TEXT, status TEXT, ends_at TIMESTAMP WITH TIME ZONE,
                   transactions BIGINT, attachment_bytes BIGINT, total BIGINT)
    LANGUAGE sql
    STABLE
    SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$
    WITH people AS (
        SELECT u.id AS user_id, u.name, u.email, u.created_at, u.last_seen_at, s.plan, s.status,
               CASE WHEN s.status = 'TRIALING' OR s.current_period_end IS NULL THEN s.trial_ends_at
                    ELSE ((s.current_period_end + 1)::timestamp AT TIME ZONE 'America/Sao_Paulo') - interval '1 millisecond'
               END AS ends_at,
               (SELECT count(*) FROM transactions t WHERE t.workspace_id = u.personal_workspace_id) AS transactions,
               (SELECT coalesce(sum(a.size), 0) FROM attachments a WHERE a.workspace_id = u.personal_workspace_id)::bigint AS attachment_bytes
        FROM users u LEFT JOIN subscriptions s ON s.user_id = u.id
        WHERE coalesce(p_search, '') = ''
           OR u.name ILIKE '%' || replace(replace(replace(p_search, '\', '\\'), '%', '\%'), '_', '\_') || '%'
           OR u.email ILIKE '%' || replace(replace(replace(p_search, '\', '\\'), '%', '\%'), '_', '\_') || '%'
    )
    SELECT p.user_id, p.name, p.email, p.created_at, p.last_seen_at, p.plan, p.status, p.ends_at,
           p.transactions, p.attachment_bytes, count(*) OVER ()
    FROM people p
    ORDER BY
        CASE WHEN p_desc THEN NULL ELSE CASE p_sort WHEN 'name' THEN lower(p.name) WHEN 'email' THEN lower(p.email)
            WHEN 'plan' THEN p.plan WHEN 'status' THEN p.status END END ASC NULLS LAST,
        CASE WHEN p_desc THEN CASE p_sort WHEN 'name' THEN lower(p.name) WHEN 'email' THEN lower(p.email)
            WHEN 'plan' THEN p.plan WHEN 'status' THEN p.status END END DESC NULLS LAST,
        CASE WHEN p_desc THEN NULL ELSE CASE p_sort WHEN 'lastSeenAt' THEN p.last_seen_at WHEN 'endsAt' THEN p.ends_at
            WHEN 'createdAt' THEN p.created_at END END ASC NULLS LAST,
        CASE WHEN p_desc THEN CASE p_sort WHEN 'lastSeenAt' THEN p.last_seen_at WHEN 'endsAt' THEN p.ends_at
            WHEN 'createdAt' THEN p.created_at END END DESC NULLS LAST,
        CASE WHEN p_desc THEN NULL ELSE CASE p_sort WHEN 'transactions' THEN p.transactions
            WHEN 'attachmentBytes' THEN p.attachment_bytes END END ASC NULLS LAST,
        CASE WHEN p_desc THEN CASE p_sort WHEN 'transactions' THEN p.transactions
            WHEN 'attachmentBytes' THEN p.attachment_bytes END END DESC NULLS LAST,
        p.created_at DESC, p.user_id
    LIMIT p_limit OFFSET p_offset
$$;

REVOKE ALL ON FUNCTION billing_workspace_of_asaas_subscription(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION admin_subscription_counts() FROM PUBLIC;
REVOKE ALL ON FUNCTION admin_trials_ending(INTEGER) FROM PUBLIC;
REVOKE ALL ON FUNCTION admin_signups_per_day(INTEGER) FROM PUBLIC;
REVOKE ALL ON FUNCTION admin_list_users(TEXT, TEXT, BOOLEAN, INTEGER, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION billing_workspace_of_asaas_subscription(TEXT) TO plannu_app;
GRANT EXECUTE ON FUNCTION admin_subscription_counts() TO plannu_app;
GRANT EXECUTE ON FUNCTION admin_trials_ending(INTEGER) TO plannu_app;
GRANT EXECUTE ON FUNCTION admin_signups_per_day(INTEGER) TO plannu_app;
GRANT EXECUTE ON FUNCTION admin_list_users(TEXT, TEXT, BOOLEAN, INTEGER, INTEGER) TO plannu_app;
