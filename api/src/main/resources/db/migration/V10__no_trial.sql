-- No free trial any more (the live demo replaces it): a new account starts with no subscription (NONE) and can only read until
-- it pays. COMP, the paid statuses and self-hosting (plannu.billing.enabled=false) are as before.
--
-- Also stores what Asaas was asked to charge (charge_cents) so a webhook can be compared with it.

-- The owner is bound by the FORCEd policies too, which only let it read: switch them off for this one update.
ALTER TABLE subscriptions NO FORCE ROW LEVEL SECURITY;
ALTER TABLE subscriptions DROP CONSTRAINT subscriptions_status_check;
UPDATE subscriptions SET status = 'NONE' WHERE status = 'TRIALING';
ALTER TABLE subscriptions FORCE ROW LEVEL SECURITY;

ALTER TABLE subscriptions
    ADD CONSTRAINT subscriptions_status_check CHECK (status IN ('NONE', 'ACTIVE', 'PAST_DUE', 'CANCELED', 'EXPIRED', 'COMP')),
    ALTER COLUMN status SET DEFAULT 'NONE',
    DROP COLUMN trial_ends_at,
    ADD COLUMN charge_cents BIGINT CHECK (charge_cents > 0);

-- Provisioning: a subscription row with no status yet (NONE), and no trial.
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
        INSERT INTO subscriptions (workspace_id, user_id) VALUES (v_workspace, v_user);
        PERFORM set_config('app.workspace_id', coalesce(v_previous, ''), true);
    ELSE
        UPDATE users u SET last_seen_at = now()
        WHERE u.keycloak_subject = p_subject AND (u.last_seen_at IS NULL OR u.last_seen_at < now() - interval '1 hour');
    END IF;

    RETURN QUERY
        SELECT u.id, u.email, u.name, u.personal_workspace_id FROM users u WHERE u.keycloak_subject = p_subject;
END
$$;

-- The 7-day list is about paid accounts now: periods that end (a renewal due, or a canceled account about to lose access).
DROP FUNCTION admin_trials_ending(INTEGER);

CREATE FUNCTION admin_periods_ending(p_days INTEGER) RETURNS BIGINT
    LANGUAGE sql
    STABLE
    SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$
    SELECT count(*) FROM subscriptions s
    WHERE s.status IN ('ACTIVE', 'CANCELED')
      AND s.current_period_end >= (now() AT TIME ZONE 'America/Sao_Paulo')::date
      AND s.current_period_end <= (now() AT TIME ZONE 'America/Sao_Paulo')::date + p_days
$$;

REVOKE ALL ON FUNCTION admin_periods_ending(INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION admin_periods_ending(INTEGER) TO plannu_app;

-- Same signature as V7, without the trial: the end is the end of the paid period.
CREATE OR REPLACE FUNCTION admin_list_users(p_search TEXT, p_sort TEXT, p_desc BOOLEAN, p_limit INTEGER, p_offset INTEGER)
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
               ((s.current_period_end + 1)::timestamp AT TIME ZONE 'America/Sao_Paulo') - interval '1 millisecond' AS ends_at,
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
